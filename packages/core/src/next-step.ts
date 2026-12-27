// The step an application is due after a turn that ended, which waits for the person's Continue
// when nothing starts it. A notification and the phone's list tell of it (T3_FEATURES §2).
import { Effect } from "effect";
import {
  type Attention,
  attentionOf,
  canWait,
  isHold,
  type PagesHand,
  statusStands,
} from "./attention.ts";
import { type DueTurn, dueTurn } from "./fit.ts";
import { leftToPerson } from "./resume.ts";
import { leftUndone, runsOf } from "./runs.ts";
import { resting } from "./settle.ts";
import { askedTailoring } from "./tailor-ask.ts";
import { waitsInLine } from "./waiting-line.ts";

/** The turns that use the tab. The search goes on to a turn that opens the page it found. */
export const IN_THE_TAB: ReadonlySet<DueTurn> = new Set<DueTurn>(["search", "job", "fill"]);

/**
 * The step after the last turn of `application` that has not started, if any. A turn that failed or
 * that the person stopped led to none, and one in the line or put aside waits on purpose. One in a
 * page the person has waits for their Hand back. None is due where the status they set ended what
 * the last turn asked, as they go on by hand. The app knows as `page` how they came to it, and
 * the runs only that they have it. Between two turns this holds for a moment, so whoever tells of it
 * waits that moment first.
 */
export const nextStep = (application: number, page?: PagesHand) =>
  Effect.gen(function* () {
    if (!(yield* canWait(application))) return undefined;
    const last = (yield* runsOf(application)).at(-1);
    if (last === undefined || last.state === "working" || leftUndone(last)) return undefined;
    if (yield* statusStands(application)) return undefined;
    const due = yield* dueTurn(application);
    if (due === "none" || due === "noCv") return undefined;
    if (yield* waitsInLine(application)) return undefined;
    if ((yield* resting).has(application)) return undefined;
    const kept = (yield* leftToPerson(application)) ? "taken" : undefined;
    const hand = IN_THE_TAB.has(due) ? (page ?? kept) : undefined;
    const waits: Attention =
      hand === undefined
        ? { kind: "next", key: `next:${String(last.id)}` }
        : { kind: "form", key: `page:${String(last.id)}`, page: hand };
    return waits;
  });

/** Whether the turn that `application` waits in the line for is what the person answered `waits` with:
 * a retry of what stopped the agent, or their comments on its changes to the CV. No turn answers for
 * them that another copy was sent. */
const answered = (application: number, waits: Attention) =>
  Effect.gen(function* () {
    const { kind } = waits;
    if (isHold(waits) || !(yield* waitsInLine(application))) return false;
    if (kind === "failed" || kind === "agent") return true;
    return kind === "cvChanges" && (yield* askedTailoring(application)) !== undefined;
  });

/** What `application` waits on the person for now, but what they answered with a turn in the line. */
export const waitsUnanswered = (application: number) =>
  Effect.gen(function* () {
    const waits = yield* attentionOf(application);
    if (waits === undefined || (yield* answered(application, waits))) return undefined;
    return waits;
  });

/** What `application` waits on the person for now, a next step that has not started among it. */
export const waitsOrNext = (application: number, page?: PagesHand) =>
  Effect.gen(function* () {
    // One in the line has no next step either (`nextStep`).
    return (yield* waitsUnanswered(application)) ?? (yield* nextStep(application, page));
  });
