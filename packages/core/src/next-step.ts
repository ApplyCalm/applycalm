// The step an application is due after a turn that ended, which waits for the person's Continue
// when nothing starts it. A notification and the phone's list tell of it (T3_FEATURES §2).
import { Effect } from "effect";
import { type Attention, attentionOf, canWait } from "./attention.ts";
import { dueTurn } from "./fit.ts";
import { leftUndone, runsOf } from "./runs.ts";
import { resting } from "./settle.ts";
import { waitsInLine } from "./waiting-line.ts";

/**
 * The step after the last turn of `application` that has not started, if any. A turn that failed or
 * that the person stopped led to none, and one in the line or put aside waits on purpose. Between
 * two turns this holds for a moment too, so whoever tells of it waits that moment first.
 */
export const nextStep = (application: number) =>
  Effect.gen(function* () {
    if (!(yield* canWait(application))) return undefined;
    const last = (yield* runsOf(application)).at(-1);
    if (last === undefined || last.state === "working" || leftUndone(last)) return undefined;
    const due = yield* dueTurn(application);
    if (due === "none" || due === "noCv") return undefined;
    if (yield* waitsInLine(application)) return undefined;
    if ((yield* resting).has(application)) return undefined;
    const waits: Attention = { kind: "next", key: `next:${String(last.id)}` };
    return waits;
  });

/** What `application` waits on the person for now, a next step that has not started among it. */
export const waitsOrNext = (application: number) =>
  Effect.gen(function* () {
    return (yield* attentionOf(application)) ?? (yield* nextStep(application));
  });
