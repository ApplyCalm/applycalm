// What an application waits on the person for, or how its agent failed, as a notification names it
// (T3_FEATURES, "Desktop notifications"). A waiting card comes before how its run ended.
import { Effect } from "effect";
import { AT_WORK, statusOf } from "./applications.ts";
import { waitingFit } from "./fit.ts";
import { helpersOf } from "./helpers.ts";
import { closedBeforeApplying } from "./postings.ts";
import { byHand, waitingApprovals } from "./page-waits.ts";
import { waitingQuestions } from "./questions.ts";
import type { RunEndReason, RunEvent } from "./run-events.ts";
import { runsOf, type StoredRun, waitingAsk } from "./runs.ts";
import { waitingTailoring } from "./tailor.ts";

export type AttentionKind =
  | "approval"
  | "question"
  | "site"
  | "fit"
  | "cvChanges"
  | "helper"
  | "form"
  | "ready"
  | "agent"
  | "failed";

export interface Attention {
  readonly kind: AttentionKind;
  /** The same for as long as the same thing waits, so it is told of once. */
  readonly key: string;
  /** What the agent's own setup asks, a question of its own too. Its card alone answers it. */
  readonly request?: true;
  /** The site to confirm is a job board's or a frame's, so no card calls it the employer's own. */
  readonly otherSite?: true;
  /** What is ready is the pack for a form the person fills, and no form. */
  readonly pack?: true;
  /** The request is about a new application the agent suggested, so its words ask for no permission. */
  readonly suggestion?: true;
}

// The person's own ends, a closed posting, which the feed says, and the app's closing are no news.
const NO_NEWS: ReadonlySet<string> = new Set<RunEndReason>([
  "byPerson",
  "tookControl",
  "otherApplication",
  "postingClosed",
]);

/** What the last word of a run asks of the person, once the run is over. */
function endKind(last: RunEvent | undefined): AttentionKind | undefined {
  if (last?.kind === "provider" || last?.kind === "noCv") return "agent";
  if (last?.kind !== "ended" || "cutOff" in last || NO_NEWS.has(last.reason)) return undefined;
  return "failed";
}

/** The form the page sent by itself that still waits for Send it. */
const heldForm = (events: readonly RunEvent[]): string | undefined => {
  const last = events.findLast((event) => ["held", "heldEnded", "heldLetGo"].includes(event.kind));
  return last?.kind === "held" ? last.form : undefined;
};

const madeIn = (run: StoredRun): boolean =>
  run.events.some((event) => event.kind === "pack" || event.kind === "emailDraft");

/** What the runs of an application ask of the person beside its cards. */
function ofRuns(runs: readonly StoredRun[]) {
  const run = runs.at(-1);
  if (run === undefined) return undefined;
  const held = heldForm(run.events);
  if (held !== undefined) return { kind: "form" as const, key: `held:${held}` };
  const hands = byHand(runs);
  const handoff = run.events.findLast((event) => event.kind === "handoff");
  if (handoff?.kind === "handoff" && !hands)
    return {
      kind: handoff.reason === "ready_to_submit" ? ("ready" as const) : ("form" as const),
      key: `handoff:${String(run.id)}:${handoff.at}`,
    };
  // Back to by hand, the pack an earlier run made is what they send, whatever came late after that,
  // such as a phone's answer to a question of this run.
  const back = hands && run.events.some((event) => event.kind === "siteAnswer");
  const made = back ? runs.findLast(madeIn) : [run].find(madeIn);
  if (made !== undefined) {
    const pack = made.events.some((event) => event.kind === "pack");
    const key = `made:${String(made.id)}`;
    return { kind: "ready" as const, key, ...(pack ? { pack } : {}) };
  }
  const kind = run.state === "working" ? undefined : endKind(run.events.at(-1));
  return kind === undefined ? undefined : { kind, key: `ended:${String(run.id)}` };
}

/** The first thing that waits on the person in `application` beside its agent's own requests. */
const firstWait = (application: number, { helpers }: { readonly helpers: boolean }) =>
  Effect.gen(function* () {
    const runs = yield* runsOf(application);
    const questions = (yield* waitingQuestions(application)).map(({ number }) => number);
    // One run's questions are one thing to answer, however many it asks.
    const asking = runs.findLast((run) =>
      run.events.some((event) => event.kind === "question" && questions.includes(event.number)),
    );
    if (asking !== undefined) return attention("question", asking.id);
    // One yes covers each that waits for the same provider, so they are one thing too.
    const asked = helpers ? yield* helpersOf(application) : [];
    const helper = asked.find(({ state }) => state === "asking");
    if (helper !== undefined) return attention("helper", helper.id);
    const site = yield* waitingAsk(application);
    if (site !== undefined) return siteAttention(site);
    const fit = yield* waitingFit(application);
    if (fit !== undefined) return attention("fit", fit);
    const tailoring = yield* waitingTailoring(application);
    if (tailoring !== undefined) return attention("cvChanges", tailoring.run);
    return ofRuns(runs);
  });

/** What holds the agent of `application` up beside its requests. It works on while a helper asks. */
export const waitsFor = (application: number) => firstWait(application, { helpers: false });

/** The first thing the run at work asks before it goes on: a yes or a no, or its own question. */
function approvalOf(runs: readonly StoredRun[]): Attention | undefined {
  const run = runs.find((each) => each.state === "working" && waitingApprovals(each).length > 0);
  if (run === undefined) return undefined;
  const first = waitingApprovals(run)[0];
  const asked = run.events.find((event) => event.kind === "approval" && event.number === first);
  const asks = asked?.kind === "approval" ? asked.asks : undefined;
  const key = `approval:${run.id}:${String(first)}`;
  const waits = {
    kind: asks === "questions" ? "question" : "approval",
    key,
    request: true,
  } as const;
  return asks === "application" ? { ...waits, suggestion: true } : waits;
}

/**
 * What `application` waits on the person for now, if anything. One that left work waits on nothing,
 * nor does one whose posting closed before the person applied, which settled it.
 */
export const attentionOf = (application: number) =>
  Effect.gen(function* () {
    if (!AT_WORK.includes(yield* statusOf(application))) return undefined;
    if (yield* closedBeforeApplying(application)) return undefined;
    // The agent stands still until the person answers it, so its request comes first.
    return (
      approvalOf(yield* runsOf(application)) ?? (yield* firstWait(application, { helpers: true }))
    );
  }).pipe(
    // One the person deleted meanwhile waits on nothing either.
    Effect.catchTag("ApplicationNotFound", () => Effect.succeed(undefined)),
  );

const attention = (kind: AttentionKind, on: number): Attention => ({
  kind,
  key: `${kind}:${String(on)}`,
});

type SiteWait = NonNullable<Effect.Success<ReturnType<typeof waitingAsk>>>;
const siteAttention = ({ run, ask }: SiteWait): Attention => ({
  ...attention("site", run),
  ...(ask.board === true || ask.framed === true ? { otherSite: true } : {}),
});
