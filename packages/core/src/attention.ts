// What an application waits on the person for, or how its agent failed, as a notification names it
// (T3_FEATURES, "Desktop notifications"). A waiting card comes before how its run ended.
import { Effect } from "effect";
import { AT_WORK, lastMove, statusOf } from "./applications.ts";
import { waitingFit } from "./fit.ts";
import { helpersOf } from "./helpers.ts";
import { familyOf, holdOf, isShown, noticeOf } from "./fork-hold.ts";
import { closedBeforeApplying } from "./postings.ts";
import { goesOnAtReset } from "./limit-waits.ts";
import {
  byHand,
  countedRuns,
  cvStep,
  formOver,
  lastWord,
  maybeSentIn,
  saidByHand,
  waitingApprovals,
} from "./page-waits.ts";
import { waitingQuestions } from "./questions.ts";
import type { RunEndReason, RunEvent } from "./run-events.ts";
import { confirmedHosts, runsOf, type StoredRun, waitingAsk } from "./runs.ts";
import { waitingTailoring } from "./tailor.ts";
import { askedTailoring } from "./tailor-ask.ts";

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
  | "failed"
  | "next";

/**
 * How the person came to a page they have: they took it, or a button the guard refused gave it to
 * them, which they may not have seen.
 */
export type PagesHand = "taken" | "refused";

export interface Attention {
  readonly kind: AttentionKind;
  /** The same for as long as the same thing waits, so it is told of once. */
  readonly key: string;
  /** What the agent's own setup asks, a question of its own too. Its card alone answers it. */
  readonly request?: true;
  /** The site to confirm is a job board's or a frame's, so no card calls it the employer's own. */
  readonly otherSite?: true;
  /** What stands ready in place of a filled-in form: the email's draft, or the CV and answers. */
  readonly made?: "email" | "pack";
  /** The request is about something the agent suggested, so its words ask for no permission. */
  readonly suggestion?: true;
  /** What it suggested is a message for the agent of another application. */
  readonly toSend?: true;
  /** It suggested a copy of its application, or to use the CV of a copy in the original. */
  readonly ofCopy?: "copy" | "cvBack";
  /**
   * The page of the filled form closed with the app, so the next step is to have it filled again, or
   * first to confirm its site again, whose yes the person took back.
   */
  readonly gone?: "refill" | "site";
  /** The agent had no CV to propose. A phone can have one made too, unlike the other stops. */
  readonly noCv?: true;
  /** The page to go on in is the person's already. One they took themselves is no news to them. */
  readonly page?: PagesHand;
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
export const heldForm = (events: readonly RunEvent[]): string | undefined => {
  const closed = new Set<string>();
  const last = events.findLast((event) => {
    if (event.kind === "heldEnded" || event.kind === "heldLetGo") closed.add(event.form);
    return event.kind === "held" && !closed.has(event.form);
  });
  return last?.kind === "held" ? last.form : undefined;
};

const madeIn = (run: StoredRun): boolean =>
  run.events.some((event) => event.kind === "pack" || event.kind === "emailDraft");

/**
 * When the person last said that the site they filled by hand is no portal, in the last of `runs`,
 * where no turn went on since. That run may have made the pack, or have stopped or only answered.
 */
function corrected(runs: readonly StoredRun[]): string | undefined {
  const events = runs.at(-1)?.events ?? [];
  const at = events.findLastIndex((event) => event.kind === "siteAnswer");
  const answer = events[at];
  if (answer?.kind !== "siteAnswer" || !answer.confirmed) return undefined;
  if (events.slice(0, at).some((event) => event.kind === "pack")) return answer.at;
  const before = [...runs.slice(0, -1).flatMap((run) => run.events), ...events.slice(0, at)];
  return lastWord(events) === answer && saidByHand(before) ? answer.at : undefined;
}

/**
 * What the last handoff `at` asks of the person, by what came `since`. A form on its way to be
 * filled again asks nothing, and neither does one on a site they said is not the one. One whose
 * page closed with the app is to be filled again, unless they may have sent it.
 */
function ofHandoff(
  { reason, at }: Extract<RunEvent, { kind: "handoff" }>,
  run: StoredRun,
  since: readonly RunEvent[],
): Attention | undefined {
  const key = `handoff:${String(run.id)}:${at}`;
  if (reason !== "ready_to_submit") return { kind: "form", key };
  if (formOver(since)) return undefined;
  if (!since.some(({ kind }) => kind === "pageClosed")) return { kind: "ready", key };
  return { kind: "form", key, ...(maybeSentIn(since) ? {} : { gone: "refill" as const }) };
}

/**
 * What the runs of an application ask of the person beside its cards. While `due`, a turn goes on
 * with what they last said, or is about to.
 */
function ofRuns(runs: readonly StoredRun[], due: boolean): Attention | undefined {
  const counted = countedRuns(runs);
  const run = counted.at(-1);
  if (run === undefined) return undefined;
  const held = heldForm(run.events);
  if (held !== undefined) return { kind: "form" as const, key: `held:${held}` };
  const hands = byHand(runs);
  const handoff = run.events.findLast((event) => event.kind === "handoff");
  if (handoff?.kind === "handoff" && !hands)
    return ofHandoff(handoff, run, run.events.slice(run.events.indexOf(handoff)));
  // Back to by hand, the pack an earlier run made is what they send, whatever came late after that,
  // such as a phone's answer to a question of this run.
  const since = runs.slice(runs.indexOf(run)).flatMap(({ events }) => events);
  const back = hands && since.some((event) => event.kind === "siteAnswer");
  const made = back ? counted.findLast(madeIn) : [run].find(madeIn);
  const filled = hands ? undefined : corrected(runs);
  if (filled !== undefined)
    return due
      ? undefined
      : { kind: "form" as const, key: `corrected:${String(run.id)}:${filled}` };
  if (made !== undefined) {
    const pack = made.events.some((event) => event.kind === "pack");
    const key = `made:${String(made.id)}`;
    return { kind: "ready" as const, key, made: pack ? ("pack" as const) : ("email" as const) };
  }
  // The page of a form that waited for Send it closed with the app, so it is theirs to open again.
  const lost = !hands && run.events.some((event) => event.kind === "pageClosed");
  const last = lastWord(run.events);
  const ended = endKind(last) ?? (lost ? "form" : undefined);
  const kind = run.state === "working" ? undefined : ended;
  if (kind === undefined) return undefined;
  const noCv = last?.kind === "noCv" ? { noCv: true as const } : {};
  return { kind, key: `ended:${String(run.id)}`, ...noCv };
}

const OF_RUNS = ["ended", "handoff", "corrected", "made"];

/** Whether `waits` is what a run left when it ended, which no card asks. */
export const leftByRun = ({ key }: Attention): boolean => OF_RUNS.includes(key.split(":")[0] ?? "");

/** When the last run ended, or the person's word on its site after that. */
function lastSaid(runs: readonly StoredRun[]): string | undefined {
  const run = countedRuns(runs).at(-1);
  if (run === undefined || run.endedAt === null) return undefined;
  const since = runs.slice(runs.indexOf(run)).flatMap(({ events }) => events);
  const answer = since.findLast((event) => event.kind === "siteAnswer");
  return answer !== undefined && answer.at > run.endedAt ? answer.at : run.endedAt;
}

/** The status the person moved `application` to since the last of its `runs` ended, if they did. */
export const movedSince = (application: number, runs: readonly StoredRun[]) =>
  Effect.gen(function* () {
    const said = lastSaid(runs);
    const move = said === undefined ? undefined : yield* lastMove(application);
    return said !== undefined && move !== undefined && move.at >= said ? move.status : undefined;
  });

/** `asks` of a closed form, which asks for a yes to its site first where they took that back. */
const onItsSite = (application: number, runs: readonly StoredRun[], asks: Attention | undefined) =>
  Effect.gen(function* () {
    if (asks?.gone === undefined) return asks;
    const events = runs.flatMap((run) => run.events);
    const card = events.findLast((event) => event.kind === "site" && event.framed !== true);
    if (card?.kind !== "site") return asks;
    const stands = (yield* confirmedHosts(application)).includes(card.domain);
    return stands ? asks : { ...asks, gone: "site" as const };
  });

/** What the runs of `application` ask, and whether a status the person set since then ended it. */
const askOfRuns = (application: number, runs: readonly StoredRun[], due: boolean) =>
  Effect.gen(function* () {
    const asks: Attention | undefined = yield* onItsSite(application, runs, ofRuns(runs, due));
    if (asks === undefined || !leftByRun(asks)) return { asks, over: false };
    const moved = yield* movedSince(application, runs);
    const agree = moved === "ready" && asks.kind === "ready";
    return { asks, over: moved !== undefined && !agree };
  });

/** Whether the status the person set ended what the last run of `application` asked of them. */
export const statusStands = (application: number) =>
  Effect.gen(function* () {
    const runs = yield* runsOf(application);
    return (yield* askOfRuns(application, runs, false)).over;
  });

const HOLD = "hold:";

/** Whether `waits` is on the person to say that they go on beside the other copies of the job. */
export const isHold = ({ key }: Attention): boolean => key.startsWith(HOLD);

/** What holds a fork, or the one it came from, past its approved CV until the person goes on. */
const heldBack = (application: number, runs: readonly StoredRun[]) =>
  Effect.gen(function* () {
    if (cvStep(runs) !== "approved" || runs.some(({ state }) => state === "working"))
      return undefined;
    const family = yield* familyOf(application);
    const hold = holdOf(family, application);
    const notice = noticeOf(family, application, runs, false);
    if (hold === undefined || notice === undefined || !isShown(notice)) return undefined;
    return { kind: "agent" as const, key: `${HOLD}${hold.key}` };
  });

/** Whether the agent works on the person's comments on the waiting CV changes of `application`. */
const worksOnComments = (application: number, runs: readonly StoredRun[]) =>
  Effect.gen(function* () {
    if (runs.at(-1)?.state !== "working") return false;
    return (yield* askedTailoring(application)) !== undefined;
  });

/** The first thing that waits on the person in `application` beside its agent's own requests. */
const firstWait = (
  application: number,
  { helpers, due }: { readonly helpers: boolean; readonly due: boolean },
) =>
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
    if (tailoring !== undefined && !(yield* worksOnComments(application, runs)))
      return attention("cvChanges", tailoring.run);
    const held: Attention | undefined = yield* heldBack(application, runs);
    if (held !== undefined) return held;
    const { asks, over } = yield* askOfRuns(application, runs, due);
    return over ? undefined : asks;
  });

/** What holds the agent of `application` up beside its requests. It works on while a helper asks. */
export const waitsFor = (application: number) =>
  firstWait(application, { helpers: false, due: true });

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
  if (asks === "message") return { ...waits, suggestion: true, toSend: true };
  if (asks === "copy" || asks === "cvBack") return { ...waits, suggestion: true, ofCopy: asks };
  return asks === "application" ? { ...waits, suggestion: true } : waits;
}

/**
 * Whether anything in `application` may wait on the person at all. Nothing does in one that left
 * work or was deleted, nor in one whose posting closed before they applied, which settled it.
 */
export const canWait = (application: number) =>
  Effect.gen(function* () {
    if (!AT_WORK.includes(yield* statusOf(application))) return false;
    return !(yield* closedBeforeApplying(application));
  }).pipe(Effect.catchTag("ApplicationNotFound", () => Effect.succeed(false)));

/** What `application` waits on the person for now, if anything. */
export const attentionOf = (application: number) =>
  Effect.gen(function* () {
    if (!(yield* canWait(application))) return undefined;
    // The agent stands still until the person answers it, so its request comes first.
    const asked = approvalOf(yield* runsOf(application));
    const due = (yield* statusOf(application)) === "in_progress";
    const waits = asked ?? (yield* firstWait(application, { helpers: true, due }));
    // The person said that it goes on by itself once its usage limit resets.
    const goesOn = waits?.kind === "failed" && (yield* goesOnAtReset(application));
    return goesOn ? undefined : waits;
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
