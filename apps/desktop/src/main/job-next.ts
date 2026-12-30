// Which turn a job's run goes on with. ApplyCalm picks it, not the agent (PROGRESS, Questions 12):
// the search while an application started from words has no link, then the first turn until the job, its route and its site are settled, then the fit turn, which
// proposes a CV (ARCHITECTURE §7, step 2), then, once the person chose one, tailoring (step 3),
// and after Approve CV the fill turn, on the site the person confirmed (Questions 14).
import { addressToOpen } from "@applycalm/browser-engine/address";
import { takesPictures } from "@applycalm/core/attachments";
import type { AgentChoice } from "@applycalm/core/agent-choices";
import { pressOf } from "@applycalm/core/compare-cvs";
import { refusedSite, waitsForHandBack } from "@applycalm/core/fill";
import { dueByAnswers, dueTurn, noteNoCv, recordedJob } from "@applycalm/core/fit";
import { yesOf } from "@applycalm/core/job-yes";
import { searchWords } from "@applycalm/core/message-reads";
import { sinceCard } from "@applycalm/core/page-waits";
import { queuedMessages, takeSearchWords, toldMessages, whole } from "@applycalm/core/messages";
import { lastRunAsked } from "@applycalm/core/questions";
import { append, changeStatus, leftUndone, runsOf } from "@applycalm/core/runs";
import { askedTailoring, markAsked } from "@applycalm/core/tailor-ask";
import type { Joins } from "@applycalm/core/waiting-line";
import { Clock, Effect } from "effect";
import type { Playbook } from "@applycalm/harness-bridge/playbooks";
import { fitTurn, jobTurn, lookAgainTurn } from "@applycalm/harness-bridge/tools/job-task";
import { startFitTools } from "@applycalm/harness-bridge/tools/server";
import { fillingTurn } from "./job-fill.ts";
import { type AfterSend, sameSend } from "./after-send.ts";
import type { FillSequence } from "./job-cleanup.ts";
import { emailTurnScope, packTurnScope } from "./job-pack.ts";
import type { AnyScope, TurnScope, TurnTools } from "./job-run.ts";
import type { Agreed, Recipient } from "./run-agent.ts";
import { searchScope } from "./job-search.ts";
import { tailoringTurn } from "./job-tailor.ts";
import { messagesTo, toldAfterSiteTo } from "./job-told.ts";
import type { Language } from "../shared/settings.ts";
import { type UnderWay, untilOver } from "./under-way.ts";
import type { AddsApplication } from "./browser-profiles.ts";
import type { SendsAsIs } from "./cv-as-is.ts";
import type { Workspace } from "./workspace.ts";

/** What a request says of its place in the line, and what it goes on with once its turn comes. */
export interface Asks extends Pick<Joins, "front" | "handedBack" | "chosen" | "limit"> {
  /** The possible send the person saw when they chose Continue filling. */
  readonly afterSend?: AfterSend | undefined;
  /** The paired phone that asks, and whether the person allows it still. */
  readonly phone?: number | undefined;
  readonly allowed?: (() => boolean) | undefined;
  /**
   * Whether the person allows the phone still whose Continue or Start now starts what waits. Whoever
   * asked for the turn before stays the one who did.
   */
  readonly pressed?: (() => boolean) | undefined;
  readonly confirmed?: Confirmed;
  /** Whether it is the person's Try again, which starts a fill though the tab is theirs. */
  readonly again?: true;
  /** Whether it is a phone's Try again, whose turn takes no tab from the person. */
  readonly leavesTab?: boolean;
  /** Whether the person started it though its AI account is at its limit, so no reset holds it. */
  readonly anyway?: true;
  /** Hears that it waits in the line, so its turn is not the next thing to happen. */
  readonly joined?: () => void;
  /** Whether the request still stands as it would join the line. */
  readonly stands?: () => boolean;
}

/** Runs `turns` of `application` now, or keeps the application in the line until the agent is free. */
export type LineUp = (application: number, asks: Asks, turns: () => Promise<void>) => Promise<void>;

export interface NextTurns {
  readonly workspace: Workspace;
  /** The workspace's folder, where each application's job.md is kept. */
  readonly folder: string;
  /** Tells the page that the application's feed changed. */
  readonly changed: (application: number) => void;
  /** The playbooks a fill turn's agent may read. */
  readonly playbooks: readonly Playbook[];
  /** The app's language, as Settings holds it when a turn starts: the agent writes to the person in it. */
  readonly appLanguage: () => Language;
  /** Runs one turn to its end, and answers whether it ended with its work done. */
  readonly runTurn: (scope: AnyScope) => Promise<boolean>;
  /**
   * Runs a turn ApplyCalm starts by itself, as `runTurn` does, only when no turn is at work, so it
   * never stops a turn the person started since. Answers false when it did not start.
   */
  readonly runIfIdle: (scope: AnyScope) => Promise<boolean>;
  /** What a quit waits for, which holds the steps from one turn to the next until they are over. */
  readonly underWay?: UnderWay;
  /** The line the turns of one application wait in while another's are at work. None without it. */
  readonly line?: LineUp | undefined;
  readonly asks?: Asks;
  /** Adds a new application in its browser profile. Without it, one is added in the default. */
  readonly adds?: AddsApplication | undefined;
  /** Sends the CV as it is where the person said so. Without it, the agent tailors each. */
  readonly sendsAsIs?: SendsAsIs | undefined;
}

/** Runs `turns` once `application`'s turn in the line comes. A quit waits until they are over. */
const inLine = (next: NextTurns, application: number, turns: () => Promise<void>): Promise<void> =>
  untilOver(
    next.underWay,
    next.line === undefined ? turns() : next.line(application, next.asks ?? {}, turns),
  );

/**
 * Runs `turns` of an application whose turn before is over. Its page can be on another website by
 * then, where another agent works, and it waits for that one in the line. It asks for that with
 * whoever asked for the turn before, and with no yes for one run alone.
 */
const goesOnInLine = (
  next: NextTurns,
  application: number,
  turns: () => Promise<void>,
): Promise<void> => {
  const { phone, allowed, leavesTab, confirmed } = next.asks ?? {};
  const asks: Asks = {
    phone,
    allowed,
    ...(leavesTab === undefined ? {} : { leavesTab }),
    ...(confirmed === undefined ? {} : { confirmed: { ...confirmed, once: undefined } }),
  };
  return inLine({ ...next, asks }, application, turns);
};

/** What the person agreed to: the recipient shown then, and what their yes to a provider gives. */
export interface Confirmed extends Agreed {
  readonly recipient: Recipient;
  /** The agent shown as they sent a new job, for its first turn while they have picked none. */
  readonly chosen?: AgentChoice;
}

// A queued retry belongs to the recipient shown when the person agreed. A yes for one run goes to
// the first turn alone.
export function confirmedTurns(next: NextTurns, given: Confirmed): NextTurns {
  const { once, ...confirmed } = given;
  let left = once;
  const scoped = (scope: AnyScope): AnyScope => {
    const yes = left;
    left = undefined;
    return { ...scope, ...confirmed, once: yes };
  };
  return {
    ...next,
    asks: { ...next.asks, confirmed: given },
    runTurn: (scope) => next.runTurn(scoped(scope)),
    runIfIdle: (scope) => next.runIfIdle(scoped(scope)),
  };
}

/**
 * The job turn on `link`, which reads the person's messages once its run is at work, so one kept
 * while it waited to start is in it (council on #215). After "Not this site" it looks for another
 * page than the refused one. With `handedBack`, it goes on after the person's Hand back.
 */
export const jobTurnOf =
  (
    next: Pick<NextTurns, "workspace" | "appLanguage" | "changed">,
    application: number,
    link: string,
    handedBack = false,
  ) =>
  async () => {
    const told = await messagesTo(next, application);
    const refused = await next.workspace(refusedSite(application));
    return refused === undefined
      ? jobTurn(link, told, handedBack)
      : lookAgainTurn(link, refused, told, handedBack);
  };

/** Sends the CV as it is where the person said so. One that did not print waits on its card. */
async function sentAsIs({ sendsAsIs, changed }: NextTurns, application: number) {
  if (sendsAsIs === undefined) return undefined;
  try {
    return await sendsAsIs(application);
  } finally {
    changed(application);
  }
}

/** Runs the tailoring turn with `run`, and keeps its changes. It leads to no other turn. */
async function tailor(
  next: NextTurns,
  application: number,
  link: string,
  run: NextTurns["runTurn"],
): Promise<void> {
  const tailoring = await tailoringTurn(next, application, link);
  await run({ ...tailoring.scope, keepTailoring: tailoring.keep });
}

/**
 * Runs the fill turn with `run`. One that ends well after asking the person, whose answers came
 * while it was still ending, goes on with the fill once they are all in (Questions 15). Answers
 * whether the last one ended well, with none it made way for.
 */
async function fill(
  next: NextTurns,
  application: number,
  link: string,
  run: NextTurns["runTurn"],
): Promise<boolean> {
  const sequence: FillSequence = {};
  let start = run;
  try {
    while (await start({ ...(await fillingTurn(next, application, link)), sequence })) {
      if (sequence.afterHold && !sequence.afterHold()) return false;
      if (!(await next.workspace(lastRunAsked(application)))) return true;
      // A message alone leaves the tab the person's until their Hand back (council on #210).
      if ((await next.workspace(dueByAnswers(application))) !== "fill") return true;
      start = next.runIfIdle;
    }
    return false;
  } finally {
    sequence.waiting?.release();
  }
}

/** Whether `application` keeps its `made` pack or email draft with the CV it has now. */
const keeps = (application: number, made: "pack" | "emailDraft") =>
  Effect.map(runsOf(application), (runs) => sinceCard(runs).some(({ kind }) => kind === made));

/**
 * Notes on the last run why a due turn never started or left it undone, unless a note on it does.
 * It reads and writes the whole feed, so run it in a transaction, or a form held meanwhile is lost.
 */
const noteIncomplete = (application: number, reason: "stopped" | "otherApplication") =>
  Effect.gen(function* () {
    const last = (yield* runsOf(application)).at(-1);
    if (last === undefined || last.state === "working" || leftUndone(last)) return;
    const at = new Date(yield* Clock.currentTimeMillis).toISOString();
    yield* append(last.id, [{ kind: "ended", reason, at }]);
  });

// The employer form has Hand back, and a missing CV its own note. Every other turn needs Try again.
export const noteNotStarted = (application: number, otherJob: boolean) =>
  whole(
    Effect.gen(function* () {
      const due = yield* dueTurn(application);
      yield* markAsked(application, "needs_you");
      if (due !== "none" && due !== "fill" && due !== "noCv")
        yield* noteIncomplete(application, otherJob ? "otherApplication" : "stopped");
    }),
  );

/**
 * Notes that the turn a phone asked for may not start. A fill then waits for the person's Hand back
 * at the computer, so the application says that it needs them.
 */
export const noteRefusedTurn = (application: number) =>
  Effect.gen(function* () {
    yield* noteNotStarted(application, false);
    if ((yield* dueTurn(application)) === "fill") yield* changeStatus(application, "needs_you");
  });

/** Notes comments of the person's on the CV changes that no turn took up, so Try again shows. */
export const noteUnanswered = (application: number, otherJob: boolean) =>
  Effect.gen(function* () {
    if ((yield* askedTailoring(application)) !== undefined)
      yield* noteNotStarted(application, otherJob);
  });

/**
 * Runs the pack or email turn the scope builds with `run`. One that ends well and is due again
 * with its work kept runs once more when the person wrote while it worked. One that kept nothing
 * is noted as stopped, so Try again shows.
 */
async function runDeliverable(
  next: NextTurns,
  run: NextTurns["runTurn"],
  deliverable: { readonly expected: "pack" | "email"; readonly scope: () => Promise<TurnScope> },
): Promise<void> {
  const scope = await deliverable.scope();
  const { application } = scope;
  const made = deliverable.expected === "pack" ? "pack" : "emailDraft";
  const missing = async () =>
    !(await next.workspace(keeps(application, made))) &&
    (await next.workspace(dueTurn(application))) === deliverable.expected;
  if (!(await run({ ...scope, output: { due: deliverable.expected, missing } }))) return;
  if ((await next.workspace(dueTurn(application))) !== deliverable.expected) return;
  // Each turn takes what is queued, so one that ended well leaves only what came after it did.
  const wrote = (await next.workspace(queuedMessages(application))).length > 0;
  if (wrote) await runDeliverable(next, next.runIfIdle, deliverable);
}

/** Keeps the note that no CV is left to propose, which offers Try again. */
async function tellNoCv(next: NextTurns, application: number): Promise<void> {
  await next.workspace(noteNoCv(application));
  next.changed(application);
}

/**
 * What follows the choice of a CV. One the person said to send as it is needs no turn, so the
 * application goes on with what is due after it, run by `runGiven` as its tailoring would be.
 */
async function sendOrTailor(
  given: NextTurns,
  application: number,
  link: string,
  runGiven: NextTurns["runTurn"],
): Promise<void> {
  const asIs = await sentAsIs(given, application);
  if (asIs === "approved") await fitAfter(given, application, link, runGiven);
  if (asIs !== undefined) return;
  const onSite = await given.workspace(takesPictures(application));
  await tailor(given, application, link, (scope) => runGiven({ ...scope, onSite }));
}

/**
 * The turn due once the route is settled, run by `given`: the fit turn, or, with no CV, the note
 * that says so, or tailoring, or filling. A fit turn that ends well goes on to tailoring when the
 * person chose a CV while it worked, or to that note when they removed their last one, a fill turn
 * to filling when the person answered its questions while it ended, or to the pack when they took a
 * portal by hand, and a pack or email turn to another when the person wrote while it worked. No
 * other turn starts itself again.
 */
async function fitAfter(
  given: NextTurns,
  application: number,
  link: string,
  runGiven: NextTurns["runTurn"],
): Promise<void> {
  // Each turn is told whether the site was confirmed as it became due (untold-turns.ts).
  const confirmed = () => given.workspace(takesPictures(application));
  const onSite = await confirmed();
  const run = (scope: AnyScope) => runGiven({ ...scope, onSite });
  const runIfIdle = async (scope: AnyScope) =>
    given.runIfIdle({ ...scope, onSite: await confirmed() });
  const next = { ...given, runIfIdle };
  const due = await next.workspace(dueTurn(application));
  if (due === "noCv") await tellNoCv(next, application);
  if (due === "tailor") await sendOrTailor(given, application, link, runGiven);
  // The person can take a portal by hand while the turn that met its sign-in still ends.
  const byHand =
    due === "fill" &&
    (await fill(next, application, link, run)) &&
    (await next.workspace(dueByAnswers(application))) === "pack";
  if (due === "pack" || byHand)
    await runDeliverable(next, byHand ? next.runIfIdle : run, {
      expected: "pack",
      scope: () => packTurnScope(next, application, link),
    });
  if (due === "email")
    await runDeliverable(next, run, {
      expected: "email",
      scope: () => emailTurnScope(next, application, link),
    });
  if (due !== "fit") return;
  const job = await next.workspace(recordedJob(next.folder, application));
  const yes = await next.workspace(yesOf(application));
  const picked = yes && { picked: { gap: yes.gap } };
  // The fit turn comes after the site is confirmed, so it reads the person's pictures too, at work.
  const turn = async (stops: AbortSignal) =>
    fitTurn(job, { ...(await toldAfterSiteTo(next, application, stops)), ...picked });
  const tools = (made: TurnTools) =>
    startFitTools(
      { folder: next.folder, run: made.run, threads: made.threads, plans: made.plans },
      () => next.changed(application),
      made.helpers(),
    );
  const ended = await run({ application, link, turn, tools });
  const after = await next.workspace(dueTurn(application));
  // The other of two models starts anyway, so the first one's work never waits for a Try again.
  if (!ended && !(after === "tailor" && (await next.workspace(failedPress(application))))) return;
  if (after === "tailor") await sendOrTailor(given, application, link, given.runIfIdle);
  if (after === "noCv") await tellNoCv(next, application);
}

/** Whether the last turn of an application whose CV went to two models failed by itself. */
const failedPress = (application: number) =>
  Effect.map(
    runsOf(application),
    (runs) => runs.at(-1)?.state === "failed" && pressOf(runs) !== undefined,
  );

/** Runs follow-up job turns while the previous turn ended well, job is still due, and new messages queued. */
async function drainQueuedJobTurns(
  next: NextTurns,
  application: number,
  link: string,
): Promise<void> {
  const parsed = addressToOpen(link.trim());
  if (parsed === undefined) return;
  while ((await next.workspace(dueTurn(application))) === "job") {
    // The tab is the person's, as at a sign-in, so the job goes on with their Hand back alone.
    if (await next.workspace(waitsForHandBack(application))) return;
    if ((await next.workspace(toldMessages(application))).newMessages.length === 0) return;
    const turn = jobTurnOf(next, application, parsed.href);
    if (!(await next.runIfIdle({ application, link: parsed.href, turn }))) return;
  }
  await goesOnInLine(next, application, () =>
    fitAfter(next, application, parsed.href, next.runIfIdle),
  );
}

/**
 * Runs a first or look-again turn with `run`, then queued follow-ups or the fit turn when due. Each
 * opens pages the person has not confirmed, so it runs locked (Question 72).
 */
export const turnThenFit = (
  next: NextTurns,
  scope: TurnScope,
  run: NextTurns["runTurn"] = next.runTurn,
): Promise<void> => inLine(next, scope.application, () => thenFit(next, scope, run));

async function thenFit(
  next: NextTurns,
  scope: TurnScope,
  run: NextTurns["runTurn"],
): Promise<void> {
  if (!(await run(scope))) return;
  if ((await next.workspace(dueTurn(scope.application))) === "job") {
    await drainQueuedJobTurns(next, scope.application, scope.link);
    return;
  }
  await goesOnInLine(next, scope.application, () =>
    fitAfter(next, scope.application, scope.link, next.runIfIdle),
  );
}

/** The applications whose search is queued or at work. */
const searching = new Set<number>();

/**
 * Runs the search `application` is due and answers the link it kept. A second press of Try again
 * read the application before the first one's search kept a link, so a call while a search is
 * queued or at work, or once a link is kept, searches nothing.
 */
async function searched(next: NextTurns, application: number): Promise<string | undefined> {
  if (searching.has(application)) return undefined;
  searching.add(application);
  try {
    if ((await next.workspace(dueTurn(application))) !== "search") return undefined;
    // A look before the search has a run takes nothing.
    const words = (run?: number) =>
      next.workspace(
        run === undefined ? searchWords(application) : takeSearchWords(application, run),
      );
    const scope = searchScope(next, application, words);
    return (await next.runTurn(scope)) ? scope.search.link() : undefined;
  } finally {
    searching.delete(application);
  }
}

/**
 * Runs the search of an application started from words, then the job's first turn on the page the
 * search named. The search reads the words the application started from and no later message,
 * which the first turn reads (owner, 2026-12-08), until the person clears those words
 * (message-reads.ts).
 */
export const searchThenJob = (next: NextTurns, application: number): Promise<void> =>
  inLine(next, application, () => thenJob(next, application));

async function thenJob(next: NextTurns, application: number): Promise<void> {
  const link = await searched(next, application);
  if (link === undefined) return;
  const turn = jobTurnOf(next, application, link);
  // The app starts this turn itself, so it never stops one the person started since.
  await goesOnInLine(next, application, () =>
    thenFit(next, { application, link, turn }, next.runIfIdle),
  );
}

/**
 * Runs the turn `application` is due, as Try again, the person's yes on the site card, their word
 * on a provider, their Tailor and fill, their Approve CV and their Hand back do. None is due while
 * a card waits on the person. Only an application whose search is due has no `link`. Only their
 * Hand back is `handedBack`, as a turn told of it does not ask for the same thing again.
 */
export const goOn = (
  next: NextTurns,
  application: number,
  link: string | null,
  handedBack = false,
): Promise<void> => {
  // Its turn is told of the Hand back once its place in the line comes too.
  const asks = handedBack ? { ...next.asks, handedBack } : next.asks;
  return inLine({ ...next, ...(asks && { asks }) }, application, () =>
    dueFrom(next, application, link, handedBack),
  );
};

async function dueFrom(
  next: NextTurns,
  application: number,
  link: string | null,
  handedBack: boolean,
): Promise<void> {
  const due = await next.workspace(dueTurn(application));
  const after = next.asks?.afterSend;
  const stands = () => sameSend(next.workspace, application, after, true);
  if (handedBack && due === "fill" && !(await stands())) {
    if (next.asks?.stands?.() !== false) {
      await next.workspace(changeStatus(application, "needs_you", ["in_progress"]));
      next.changed(application);
    }
    return;
  }
  if (due === "search") return searchThenJob(next, application);
  if (link === null) return;
  if (due === "job") {
    const parsed = addressToOpen(link.trim());
    if (parsed === undefined) return;
    const turn = jobTurnOf(next, application, parsed.href, handedBack);
    return turnThenFit(next, { application, link: parsed.href, turn, handedBack });
  }
  // A fill can still wait for another turn to start or stop. Only its first run uses this answer.
  const tabFree = () => after?.samePage(true) !== false;
  const run = (scope: AnyScope) =>
    next.runTurn(handedBack && "fillSite" in scope ? { ...scope, stands, tabFree } : scope);
  await fitAfter(next, application, link, run);
}
