// The run a job link or a company and role starts, in the main process (ARCHITECTURE §5, steps 1
// to 5): the application and its runs in the workspace, and each turn on the person's Codex, which
// the person can stop. job-tools.ts holds what a turn works with.
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import type { Filling } from "@applycalm/browser-engine/guard/navigate";
import {
  answeredAtWork,
  type Asked,
  asQueued,
  type FillOwner,
  freeFor,
  runBegan,
} from "./fill-control.ts";
import type { AgentChoice } from "@applycalm/core/agent-choices";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { chooseCv, dueTurn, skipFit } from "@applycalm/core/fit";
import { endTurn } from "@applycalm/core/approvals";
import { closedBeforeApplying } from "@applycalm/core/postings";
import { keepSiteAnswer } from "@applycalm/core/portal";
import { addRunEvent } from "@applycalm/core/runs";
import type { HarnessTurn } from "@applycalm/harness-bridge/harness";
import type { Playbook } from "@applycalm/harness-bridge/playbooks";
import type { HelperRunner } from "@applycalm/harness-bridge/tools/helpers";
import type { PlanCalls } from "@applycalm/harness-bridge/tools/schedule";
import type { ToolServer } from "@applycalm/harness-bridge/tools/server";
import type { WebContents } from "electron";
import { Effect, Fiber } from "effect";
import type { SiteAnswer } from "../shared/job.ts";
import type { ConfirmedProvider } from "./cv-import-run.ts";
import type { Moved } from "./tab-driver.ts";
import type { HelperOptions } from "./helper-runs.ts";
import {
  closedOn,
  type FillSequence,
  idleFor,
  endHelpers,
  lastSteps,
  leaveWork,
  type PressedStop,
  releaseTurn,
  savingFill,
  settleClosed,
  stopByPerson,
  workingIn,
} from "./job-cleanup.ts";
import { cleanup, jobUnderWay } from "./turn-ends.ts";
import type { PersonActs } from "./job-approvals.ts";
import type { TabRun } from "./job-browser.ts";
import type { ManagedHelperRunner } from "./job-helpers.ts";
import { type Confirmed, confirmedTurns, goOn, type NextTurns, turnThenFit } from "./job-next.ts";
import { type LineAsks, type Lined, linedTurns } from "./job-line-start.ts";
import { type StartResult, type StartsAs, startsOf } from "./job-start.ts";
import type { FieldReads } from "./job-pointed.ts";
import { type Going, withGoing } from "./job-going.ts";
import { type Moves, noMoves } from "./job-moves.ts";
import { type Steering, steeringOf } from "./job-steer.ts";
import { runsLeaveTurn, startAfterHandover, tabReaders, whileAllowed } from "./job-handover.ts";
import { leftLine, type PickedByLine, runKept } from "./line-runs.ts";
import { type TabUsers, tabUsers } from "./job-readers.ts";
import { heldRun } from "./held-lines.ts";
import { type Ready, watchHandBack } from "./hand-back.ts";
import { searchEnd, type SearchScope } from "./job-search.ts";
import { type HeldTabs, heldTabs } from "./held-tabs.ts";
import {
  activityOf,
  cancelWaiting,
  type Driven,
  launchTurn,
  type Made,
  type Runs,
  sharedRuns,
  stopDriving,
} from "./job-tools.ts";
import { takeControl } from "./take-control.ts";
import { type Endings, endings } from "./job-remove.ts";
import type { Resumed } from "./job-resume.ts";
import { stoppedEnd, type TurnEnd, turnEnd } from "./job-turn-end.ts";
import type { KeptPages } from "./kept-tabs.ts";
import type { YesPhones } from "./limit-stands.ts";
import { latestRequest } from "./current-request.ts";
import { type OneAtATime, oneAtATime } from "./one-at-a-time.ts";
import type { AskedSteps, StepWork } from "./step-asks.ts";
import type { LooksOptions, TurnLooks } from "./turn-looks.ts";
import { type OwnSetups, ownSetupsOf, turnSetup } from "./own-setup.ts";
import { answerProvider, closeQuestion, keepQuestion } from "./provider-answer.ts";
import { agentUsed, type HandoverChecks, type RunAgent } from "./run-agent.ts";
import type { RunChoices } from "./run-settings.ts";
import type { HarnessFor } from "./typed-turns.ts";
import type { UnderWay } from "./under-way.ts";
import { type DueOnSite, personActs } from "./untold-turns.ts";
import type { Workspace } from "./workspace.ts";

export interface JobRunOptions
  extends HelperOptions, LooksOptions, RunChoices, Pick<NextTurns, "adds" | "sendsAsIs">, LineAsks {
  readonly takeFailed: (error: unknown) => void;
  readonly cleanupFailed: (error: unknown) => void;
  readonly checkActivity?: (() => void) | undefined;
  readonly workspace: Workspace;
  /** The workspace's folder, which holds each application's folder. */
  readonly folder: string;
  /** The folder each turn makes a folder of its own in. */
  readonly runs: string;
  /** The harness for one turn, locked down by default unless `ownSetup` is explicitly true. */
  readonly harness: HarnessFor<ConfirmedProvider | undefined>;
  /** The agent a turn runs with: the application's pick, or Settings' while it has none. */
  readonly agentOf: (picked: AgentChoice | undefined) => RunAgent;
  /**
   * Gives a turn of `application` the tabs it works in to its end, made where none is free, and
   * answers with the page of the first one.
   */
  readonly tab: (application: number) => WebContents;
  /** The tabs kept for the applications whose page waits for the person. One tab without it. */
  readonly kept?: KeptPages;
  /** Tells the page that the application's feed changed. */
  readonly changed: (application: number) => void;
  /** The playbooks a fill turn's agent may read (ATS_PLAYBOOKS §1). */
  readonly playbooks: readonly Playbook[];
  /** The forms on `application`'s line, on the tab `tabId` if given, which leaving work drops. */
  readonly heldForms: (application: number, tabId?: number) => ReadonlySet<string>;
  /** What a quit waits for besides the turns, which the page's calls add to. */
  readonly underWay?: UnderWay;
  /** Whether the sign-in `agent` runs with changed since `at` (signed-in-since.ts). */
  readonly signedInSince?: (agent: RunAgent, at: string) => Promise<boolean>;
  /** The phones whose yes waits for a reset (limit-watch.ts). */
  readonly yesPhones?: YesPhones;
  /** What tells from now on whether the person allows the paired `phone`, or nothing once not. */
  readonly phoneAllowed?: (phone: number) => Promise<(() => boolean) | undefined>;
}

/** What a turn with tools of its own makes them from. */
export interface TurnTools extends FieldReads, TurnLooks {
  readonly run: number;
  readonly cwd: string;
  /** The tab's tools for the turn, which act and record nothing once the turn has ended. */
  readonly browser: () => Promise<TabRun>;
  /** What `ac_schedule_task` asks the app about, where the turn has it. */
  readonly plans?: PlanCalls | undefined;
  /** Asks the person before each act of `work` that changes the page, where they chose that. */
  readonly steps: (work: StepWork) => AskedSteps;
  /**
   * Gives the tab to the agent for the turn (ARCHITECTURE §4.3). The person's click or key in
   * it, or their Take control, then gives it back to them and ends the turn.
   */
  readonly drive: () => FillOwner;
  /**
   * Makes the turn's runner of helper sessions, which the turn's end stops. A helper reads the
   * profile, so only a turn that does not reach the tab takes it: the fit turn (Questions 61).
   */
  readonly helpers: () => HelperRunner;
  /** The application's first tab, the form's, for what the turn keeps of it. */
  readonly page: () => WebContents;
}

/** What a turn tells the agent. */
export type TurnWords = Pick<HarnessTurn, "prompt" | "compactPrompt" | "task" | "pictures">;

/**
 * One turn of an application's run: the job link, what the agent is told, and its own tools when
 * it has them, as the fit, tailoring and filling do. Without them it has the first turn's: the
 * browser and the job's tools, and nothing that reads the profile.
 */
export interface TurnScope extends Pick<Asked, "allowed" | "phone">, DueOnSite {
  readonly application: number;
  readonly handBack?: Driven;
  readonly sequence?: FillSequence;
  readonly link: string;
  /**
   * What the agent is told, or how to read it once the turn is at work: what the person wrote, so
   * a message kept while the turn waited to start is in it, or what may take seconds to read. The
   * turn keeps its place among the others meanwhile, and Stop ends the reading.
   */
  readonly turn: TurnWords | ((signal: AbortSignal) => Promise<TurnWords>);
  /** Whether a job's turn goes on after the person's Hand back, which a question it ends with keeps. */
  readonly handedBack?: boolean;
  readonly tools?: (made: TurnTools) => Promise<ToolServer>;
  /** Quit must wait for proposed changes even when closing the tool server fails. */
  readonly keepTailoring?: (endedWell: boolean) => Promise<void>;
  /** The pack or email the turn makes. Missing, it keeps Try again though the tools fail to close. */
  readonly output?: { readonly due: "pack" | "email"; readonly missing: () => Promise<boolean> };
  /**
   * A fill turn's site, read at each of its moves: the turn holds the profile, so its tab opens the
   * job link, the form the person confirmed and pages on the sites they confirmed (ARCHITECTURE §4.4).
   */
  readonly fillSite?: () => Promise<Filling>;
  /** The address of the form a fill turn fills in. */
  readonly form?: string;
  /**
   * Whether the person pressed no Send it on the application's forms since the turn was asked. A
   * fill asked before one ends as it starts, as Take control ends it (Next 335), and so does one
   * queued before they moved the tab from the browser bar (Next 103).
   */
  readonly unsent?: () => boolean;
  /**
   * Whether the turn is still to start, asked as it would. After a restart the person can snooze or
   * settle the application while it waits (job-resume.ts), and before a phone's they can take the
   * tab (phone-retry.ts).
   */
  readonly stands?: () => Promise<boolean>;
}

/** A turn of an application's run: one on the job's link, or the search for that link. */
export type AnyScope = (TurnScope | SearchScope) & Partial<Confirmed & Asked> & PickedByLine;

/**
 * Whether a request still stands, as a save asks, and whether the person pressed no Send it on its
 * application's forms since it was asked, as a turn that would take the tab asks too (Next 335).
 * A phone's request says whether the person still allows the phone, which each turn it starts asks.
 */
export type Current = (() => boolean) & Asked;

/** The turn keeps its folder and its fiber until cleanup. */
interface Begun {
  readonly run: number;
  readonly fiber: Fiber.Fiber<string, unknown>;
  /** Ends the turn for its tools, before its end is kept. */
  readonly turnOver: AbortController;
  /** Holds who drives the tab once the turn does, which a first turn's handoff can set late. */
  readonly made: Made;
  /** Helper runner to drain when the turn ends, if this turn enabled helper delegation. */
  readonly helpers: ManagedHelperRunner | undefined;
  readonly agent: RunAgent;
}

export interface JobRuns
  extends Resumed, Endings, TabUsers, HeldTabs, Going, Steering, PersonActs, Moves, Lined {
  readonly ownSetupWorks: OwnSetups["ownSetupWorks"];
  readonly start: (sent: string, as?: StartsAs) => Promise<StartResult>;
  /** Starts what the message box of a new application sent: a link's run, or a search for words. */
  readonly send: ReturnType<typeof startsOf>["send"];
  /** Runs the turn the application is due, as Try again does (job-next.ts). */
  readonly goOn: (
    application: number,
    link: string | null,
    confirmed?: Confirmed,
    current?: Current,
  ) => Promise<void>;
  /** Watch for input from Hand back until the fill takes over or the request falls through. */
  readonly handBack: (application: number, ready: Ready) => Promise<void>;
  /** Runs a first or look-again turn, then the fit turn when it is due. */
  readonly turnThenFit: (scope: TurnScope) => Promise<void>;
  /**
   * The person's Stop: the turn at work ends, and the run keeps that the person stopped it. A turn
   * that has not answered its stop ends at once when `forced`, with every program it started, and
   * by itself when the stop came from a phone.
   */
  readonly stop: (application: number, how?: PressedStop) => Promise<void>;
  /**
   * The person's move of `application` out of work: once every turn queued before has begun, its
   * turn ends as their Stop ends it, and `move` is kept before a turn queued after asks to start.
   * A later move of theirs, which `latest` tells of, leaves the turn and the status as it made them.
   * Gives whether `move` was kept. One that gives "stays" left the application at work after all.
   */
  readonly leaveWork: (
    application: number,
    move: () => Promise<unknown>,
    latest: () => boolean,
  ) => Promise<boolean>;
  /**
   * Ends the turn of `application`, whose posting closed before the person applied, and one still
   * starting (ARCHITECTURE §6.3). The posting is kept closed first, so no turn starts after.
   */
  readonly settle: (application: number) => Promise<void>;
  /** Whether a turn of `application` is at work now. */
  readonly working: (application: number) => boolean;
  readonly answeredAtWork: (application: number, current: Current) => void;
  /** Whether any application's turn is at work now. */
  readonly anyWorking: () => boolean;
  /**
   * The person's yes to the provider the last turn of `application` asked about. Only the first
   * press on a question counts, and `ready` keeps the yes and gives the turn it goes on with.
   */
  readonly answerProvider: (
    application: number,
    ready: Parameters<typeof answerProvider>[2],
  ) => Promise<void>;
  readonly answerSite: (
    application: number,
    answer: Omit<SiteAnswer, "application">,
  ) => Promise<void>;
  /** The person's Tailor and fill on the fit card, with the CV and the language they kept. */
  readonly chooseCv: (application: number, cv: number, language: string) => Promise<void>;
  /** The person's Skip on the fit card. */
  readonly skip: (application: number) => Promise<void>;
  /** A button names its fill. A move from the browser bar takes its tab from the turn there. */
  readonly takeControl: (move: Moved) => Promise<void>;
  readonly runForHold: (application: number) => { run: number | undefined; working: boolean };
}

/** Starts the turn's run, tools and fiber. A step that fails ends the run before it rises. */
async function begin(runs: Runs, scope: AnyScope, agent: RunAgent) {
  const { workspace, changed, runs: folder } = runs.options;
  const made: Made = "handBack" in scope && scope.handBack ? { owner: scope.handBack } : {};
  const run = await runKept(runs, scope, made, agent);
  if (run === undefined) return undefined;
  const turnOver = new AbortController();
  closeQuestion(runs, scope.application);
  try {
    await runBegan(runs, scope, made, { run, over: turnOver.signal });
    changed(scope.application);
    // The run of a removed account uses no agent, so the feed tells of none that took over.
    if (!agent.removed) await workspace(addRunEvent(run, agentUsed(agent)));
    const own = await turnSetup(runs, scope, { run, agent, ended: turnOver.signal });
    const cwd = await mkdtemp(join(folder, "job-"));
    made.cwd = cwd;
    const turnRun = { ...scope, run, cwd, ended: turnOver.signal, agent };
    const fiber = await launchTurn(runs, turnRun, made, { over: turnOver, ...own });
    return { run, fiber, turnOver, made, helpers: made.helpers, agent };
  } catch (error) {
    turnOver.abort();
    keepQuestion(runs, scope, run);
    stopDriving(runs, scope.application, made.owner);
    const { fiber } = made;
    if (fiber && runs.working.get(scope.application) === fiber)
      runs.working.delete(scope.application);
    return cleanup(
      [
        () => (fiber ? runs.ends.stop(fiber, "alone") : made.tools?.stop()),
        () => endHelpers(runs, scope.application, made.helpers),
        () => workspace(endTurn(run, "failed", stoppedEnd(closedOn(runs, scope)).note)),
        ...lastSteps(runs, scope, run, made),
      ],
      error,
    );
  }
}

/**
 * Answers whether the turn finished its work and can continue. A saved CV choice
 * or answer can still lead to a follow-up if closing the tools fails.
 */
async function finish(runs: Runs, scope: AnyScope, begun: Begun): Promise<boolean> {
  const { run, fiber, helpers } = begun;
  const { workspace } = runs.options;
  let ended: TurnEnd | undefined;
  let missing = false;
  const readEnd = async () => {
    const exit = await Effect.runPromise(Fiber.await(fiber));
    begun.turnOver.abort();
    savingFill(runs, scope.application, fiber, begun.made.owner);
    const end = turnEnd(exit, runs.stoppedBy.get(fiber), closedOn(runs, scope));
    if (end.state === "ended" && end.note === undefined && "output" in scope)
      missing = await scope.output.missing();
    ended =
      "search" in scope
        ? await searchEnd(scope, run, end, begun.agent.openCode !== undefined)
        : end;
    const provider = ended.state === "failed" ? ended.provider : undefined;
    const { account, providerFile: file } = begun.agent;
    keepQuestion(runs, scope, run, provider && { provider, account, file });
  };
  const completed = () => ended?.state === "ended" && ended.note === undefined;
  let saved = false;
  const close = () => {
    const closing = runs.ends.close(fiber);
    // Tailoring ends the chain. Keep shared stop errors on the original reporting path.
    if (!saved || !completed() || "keepTailoring" in scope) return closing;
    if (runs.quitting.now || runs.stoppedBy.has(fiber)) return closing;
    return closing.catch(runs.options.cleanupFailed);
  };
  await cleanup([
    readEnd,
    async () => {
      const note: TurnEnd["note"] = missing ? { kind: "ended", reason: "stopped" } : ended?.note;
      // The end keeps what nobody answered as unanswered, so what the person just did comes first.
      await runs.approvals.answersKept(run);
      await workspace(endTurn(run, ended?.state ?? "failed", note));
      saved = true;
    },
    () => releaseTurn(runs, scope, begun, saved && completed() && !missing),
    close,
    () => ("keepTailoring" in scope ? scope.keepTailoring?.(completed()) : undefined),
    () => {
      if ("keepTailoring" in scope) runs.tailoring.delete(scope.application);
    },
    () => endHelpers(runs, scope.application, helpers),
    ...lastSteps(runs, scope, run, begun.made),
  ]);
  // Stop can arrive during the save. Take control can still be checking for a handoff.
  return (
    completed() && !missing && !runs.stoppedBy.has(fiber) && begun.made.owner?.stopped === undefined
  );
}

/** Whether a queued turn may start, and what it records as it takes over. */
type StartChecks = Pick<HandoverChecks, "when" | "claim">;

/**
 * Starts the turn of `scope` once every step queued before it has run, so a second press cannot
 * start a turn the first one misses, and answers whether it ended with its work done. `when` is
 * asked just before, and `claim` runs as it takes over. A posting closed before the person applied
 * starts none (ARCHITECTURE §6.3), nor an application not at work, nor any once the app quits, which
 * waits until the turn is over.
 */
async function queuedTurn(runs: Runs, starting: OneAtATime, scope: AnyScope, start: StartChecks) {
  const turn = startedTurn(runs, starting, asQueued(runs, scope), start);
  return jobUnderWay(runs.quitting, scope.application, turn);
}

/** The steps of `queuedTurn`. */
async function startedTurn(runs: Runs, starting: OneAtATime, scope: AnyScope, start: StartChecks) {
  const { workspace } = runs.options;
  const started = await starting.inTurn(async () => {
    const { now, deleted } = runs.quitting;
    if (now || deleted.has(scope.application)) return undefined;
    if ("keepTailoring" in scope) {
      if (runs.tailoring.has(scope.application)) return undefined;
      if ((await workspace(dueTurn(scope.application))) !== "tailor") return undefined;
    }
    if (await workspace(closedBeforeApplying(scope.application))) return undefined;
    if (!AT_WORK.includes(await workspace(statusOf(scope.application)))) return undefined;
    // One that left the line is no longer asked for, so a refusal says nothing of it.
    if (await leftLine(workspace, scope)) return undefined;
    if (!(await runsLeaveTurn(runs, scope))) return undefined;
    if ("search" in scope && (await scope.search.turn()) === undefined) return undefined;
    const begun = await startAfterHandover(runs, scope, start, begin);
    if (!begun) return undefined;
    if ("keepTailoring" in scope) runs.tailoring.add(scope.application);
    if (runs.working.get(scope.application) === begun.fiber) return begun;
    // Queued moves cannot see a cancelled start in working. Finish its cleanup here.
    await finish(runs, scope, begun);
    return undefined;
  });
  if (started === undefined) return false;
  return finish(runs, scope, started);
}

/**
 * The turns of `runs`, each started once every start queued in `starting` before it has run: when
 * asked, when no turn works, or when no turn of its own application works. Each is asked in the
 * queue, as the turn would start, so a turn started since counts.
 */
export function nextTurnsOf(runs: Runs, starting: OneAtATime, line?: NextTurns["line"]) {
  const { options } = runs;
  const { stillCurrent, takes } = latestRequest(runs, line !== undefined);
  // A later turn may already have stopped by the time the old tools finish closing.
  const pending = new Map<number, { application: number }>();
  const queued = async (scope: AnyScope, when: () => boolean, continuing = false) => {
    const { application } = scope;
    const request = { application, continuing };
    // A start its provider check stops takes nothing over, so it leaves the latest request as it was.
    const turn = queuedTurn(runs, starting, scope, {
      when,
      claim: () => {
        takes(request);
        pending.set(application, request);
      },
    });
    try {
      return (await turn) && !runs.quitting.now && pending.get(application) === request;
    } finally {
      if (pending.get(application) === request) pending.delete(application);
    }
  };
  const next: NextTurns = {
    workspace: options.workspace,
    folder: options.folder,
    changed: options.changed,
    playbooks: options.playbooks,
    appLanguage: options.appLanguage,
    underWay: runs.quitting.turns,
    line,
    adds: options.adds,
    sendsAsIs: options.sendsAsIs,
    runTurn: (scope) => queued(scope, () => true),
    runIfIdle: (scope) => queued(scope, () => idleFor(runs, scope), "sequence" in scope),
  };
  const unlessAtWork = (current: Current, handBack?: Driven): NextTurns => ({
    ...whileAllowed({ ...next, asks: { front: true, stands: current } }, current),
    runTurn: (scope) => {
      const asked = { ...scope, unsent: current.unsent, allowed: current.allowed };
      const fill = handBack && "fillSite" in scope ? { ...asked, handBack } : asked;
      return queued(fill, () => freeFor(runs, scope, handBack) && current());
    },
  });
  const retry = (current: Current): NextTurns => ({
    ...whileAllowed({ ...next, asks: { front: true, stands: current, again: true } }, current),
    runTurn: (scope) => {
      const free = () => current() && !activityOf(runs, scope.application).working;
      const { ...asks } = current;
      const asksFree = "fillSite" in scope || asks.tabFree !== undefined;
      return queued({ ...scope, ...asks }, () => !asksFree || free());
    },
  });
  return { next, unlessAtWork, stillCurrent, retry, anyWorking: workingIn(runs) };
}

/** The runs of every application, each with one turn at a time, and one for all with one tab. */
export function jobRuns(options: JobRunOptions): JobRuns {
  const readers = tabReaders(options);
  const runs = sharedRuns(options, readers);
  const starting = oneAtATime();
  const turns = linedTurns(runs, starting);
  const { next, unlessAtWork, retry, anyWorking, line } = turns;
  const { kept, ...resumes } = turns.resumes;
  return withGoing(runs, {
    line,
    used: turns.used,
    ...startsOf(next, options.agentOf),
    goOn: (application, link, confirmed, current = resumes.stillCurrent(application)) => {
      const again = retry(current);
      return goOn(confirmed ? confirmedTurns(again, confirmed) : again, application, link);
    },
    goOnUnlessAtWork: (application, link, current) =>
      goOn(unlessAtWork(current), application, link),
    ...resumes,
    handBack: (id, ready) => watchHandBack(runs, id, ready, turns.handsBack),
    turnThenFit: (scope) =>
      turnThenFit(whileAllowed({ ...next, asks: { front: true } }, scope), scope),
    stop: (id, how) => stopByPerson(runs, id, how),
    ...personActs(runs),
    ...noMoves(),
    leaveWork: (application, move, latest) =>
      turns.freeing(starting.inTurn(() => leaveWork(runs, application, move, latest))),
    settle: (application) =>
      turns.freeing(
        cleanup([
          () => cancelWaiting(runs, application),
          () => settleClosed(runs, starting, application),
        ]),
      ),
    working: (application) => runs.working.has(application),
    answeredAtWork: (id, current) => answeredAtWork(runs, id, current),
    anyWorking,
    answerProvider: (application, ready) => answerProvider(runs, application, ready, retry),
    answerSite: (application, answer) => kept(application, keepSiteAnswer(application, answer)),
    chooseCv: (application, cv, language) => kept(application, chooseCv(application, cv, language)),
    skip: async (application) => {
      await kept(application, skipFit(application));
      await runs.approvals.siteTakenBack();
    },
    takeControl: (move) => takeControl(runs, move),
    ...steeringOf(runs),
    ...ownSetupsOf(runs),
    ...tabUsers(readers),
    runForHold: (id) => heldRun(runs, id),
    ...heldTabs(runs, () => readers.currentApplication(), turns.used),
    ...endings(runs, starting, line),
  });
}
