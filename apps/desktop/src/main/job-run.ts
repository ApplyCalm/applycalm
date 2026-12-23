// The run a job link or a company and role starts, in the main process (ARCHITECTURE §5, steps 1
// to 5): the application and its runs in the workspace, and each turn on the person's Codex, which
// the person can stop. job-tools.ts holds what a turn works with.
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import type { Filling } from "@applycalm/browser-engine/guard/navigate";
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import {
  answeredAtWork,
  asQueued,
  type FillOwner,
  freeFor,
  runBegan,
  unsentSince,
} from "./fill-control.ts";
import type { AgentChoice } from "@applycalm/core/agent-choices";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { chooseCv, dueTurn, skipFit } from "@applycalm/core/fit";
import { closedBeforeApplying } from "@applycalm/core/postings";
import { addRunEvent, answerSite, employerRoute, endRun, startRun } from "@applycalm/core/runs";
import type { Place } from "@applycalm/core/tracking";
import type { Harness, HarnessTurn } from "@applycalm/harness-bridge/harness";
import type { Playbook } from "@applycalm/harness-bridge/playbooks";
import type { BrowserRun } from "@applycalm/harness-bridge/tools/browser";
import type { HelperRunner } from "@applycalm/harness-bridge/tools/helpers";
import type { ToolServer } from "@applycalm/harness-bridge/tools/server";
import type { WebContents } from "electron";
import { Effect, Fiber } from "effect";
import type { SiteAnswer } from "../shared/job.ts";
import type { Moved } from "./tab-driver.ts";
import type { ConfirmedProvider } from "./cv-import-run.ts";
import type { PickedCodex } from "./import-harness.ts";
import {
  closedOn,
  type FillSequence,
  idleFor,
  endHelpers,
  lastSteps,
  leaveWork,
  releaseTurn,
  savingFill,
  settleClosed,
  stopByPerson,
} from "./job-cleanup.ts";
import { cleanup, jobUnderWay } from "./turn-ends.ts";
import type { ManagedHelperRunner } from "./job-helpers.ts";
import { type Confirmed, confirmedTurns, goOn, type NextTurns, turnThenFit } from "./job-next.ts";
import { type StartResult, type StartsAs, startsOf } from "./job-start.ts";
import { type Going, withGoing } from "./job-going.ts";
import { type Steering, steeringOf } from "./job-steer.ts";
import { startAfterHandover, tabReaders } from "./job-handover.ts";
import { type TabUsers, tabUsers } from "./job-readers.ts";
import { heldRun } from "./held-lines.ts";
import { watchHandBack } from "./hand-back.ts";
import { searchEnd, type SearchScope } from "./job-search.ts";
import { heldTabs } from "./held-tabs.ts";
import {
  activityOf,
  browserActivityOf,
  cancelWaiting,
  type Driven,
  launchTurn,
  type Made,
  type Runs,
  sharedRuns,
  stopDriving,
  takeControl,
  personDrives,
} from "./job-tools.ts";
import { type Endings, endings } from "./job-remove.ts";
import { type Resumed, resumed } from "./job-resume.ts";
import { stoppedEnd, type TurnEnd, turnEnd } from "./job-turn-end.ts";
import { type OneAtATime, oneAtATime } from "./one-at-a-time.ts";
import { answerProvider, closeQuestion, keepQuestion } from "./provider-answer.ts";
import { agentUsed, type HandoverChecks, harnessOf, type RunAgent } from "./run-agent.ts";
import type { UnderWay } from "./under-way.ts";
import type { Workspace } from "./workspace.ts";
import type { Language } from "../shared/settings.ts";

export interface JobRunOptions {
  readonly takeFailed: (error: unknown) => void;
  readonly cleanupFailed: (error: unknown) => void;
  readonly checkActivity?: (() => void) | undefined;
  readonly workspace: Workspace;
  /** The workspace's folder, which holds each application's folder. */
  readonly folder: string;
  /** The folder each turn makes a folder of its own in. */
  readonly runs: string;
  /** The harness for one turn, locked down by default unless `ownSetup` is explicitly true. */
  readonly harness: (
    confirmed: ConfirmedProvider | undefined,
    ownSetup?: boolean,
    picked?: PickedCodex,
  ) => Harness<unknown>;
  /** The agent a turn runs with: the application's pick, or Settings' while it has none. */
  readonly agentOf: (picked: AgentChoice | undefined) => RunAgent;
  /** The app's one tab, made when a run first needs it. */
  readonly tab: () => WebContents;
  /** Tells the page that the application's feed changed. */
  readonly changed: (application: number) => void;
  /** The playbooks the app ships, which a fill turn's agent reads (ATS_PLAYBOOKS §1). */
  readonly playbooks: readonly Playbook[];
  /** Whether the person explicitly opted into "Run this AI with my own setup" (§3.3). */
  readonly ownSetup?: () => boolean;
  /** The app's language, as Settings holds it when a turn starts: the agent writes to the person in it. */
  readonly appLanguage: () => Language;
  /** The forms on `application`'s line, on the tab `tabId` if given, which leaving work drops. */
  readonly heldForms: (application: number, tabId?: number) => ReadonlySet<string>;
  /** What a quit waits for besides the turns, which the page's calls add to. */
  readonly underWay?: UnderWay;
}

/** What a turn with tools of its own makes them from. */
export interface TurnTools {
  readonly run: number;
  /** The tab's tools for the turn, which act and record nothing once the turn has ended. */
  readonly browser: () => Promise<BrowserRun>;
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
export interface TurnScope {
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
  /** Keep Try again with the run's end even if its tools fail to close. */
  readonly missingOutput?: () => Promise<boolean>;
  /**
   * A fill turn's site, read at each of its moves: the turn holds the profile, so its tab opens the
   * job link, the form the person confirmed and pages on the sites they confirmed (ARCHITECTURE §4.4).
   */
  readonly fillSite?: () => Promise<Filling>;
  /**
   * Whether the person pressed no Send it on the application's forms since the turn was asked. A
   * fill asked before one ends as it starts, as Take control ends it (Next 335), and so does one
   * queued before they moved the tab from the browser bar (Next 103).
   */
  readonly unsent?: () => boolean;
  /**
   * Whether a turn the app goes on with by itself after a restart is still to start, asked as it
   * would: the person can snooze or settle the application while the turn waits (job-resume.ts).
   */
  readonly stands?: () => Promise<boolean>;
}

/** A turn of an application's run: one on the job's link, or the search for that link. */
export type AnyScope = (TurnScope | SearchScope) & Partial<Confirmed>;

/**
 * Whether a request still stands, as a save asks, and whether the person pressed no Send it on its
 * application's forms since it was asked, as a turn that would take the tab asks too (Next 335).
 */
export type Current = (() => boolean) & { readonly unsent: () => boolean };

/**
 * Whether a turn runs locked down whatever the person's own setup says (ARCHITECTURE §3.3): a
 * search, a first or look-again turn, which has no tools of its own and opens pages the person has
 * not confirmed (Question 72), and every turn of a run off a confirmed employer site (Question 104).
 */
export const runsLocked = (scope: AnyScope, onSite: boolean): boolean =>
  "search" in scope || scope.tools === undefined || !onSite;

/**
 * Whether the route of `application` goes to the employer's site, on a card the person confirmed
 * and still holds, matched as the guard matches a page: by scheme, host and port (Question 104).
 */
export const onEmployerSite = (application: number) =>
  Effect.map(
    employerRoute(application),
    ({ address, sites }) => address !== undefined && onConfirmedSite(address, sites),
  );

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

export interface JobRuns extends Resumed, Endings, TabUsers, Going, Steering {
  readonly start: (sent: string, as?: StartsAs) => Promise<StartResult>;
  /** Starts what the message box of a new application sent: a link's run, or a search for words. */
  readonly send: (sent: string, search: number | null) => Promise<StartResult>;
  /** Runs the turn the application is due, as Try again does (job-next.ts). */
  readonly goOn: (
    application: number,
    link: string | null,
    confirmed?: Confirmed,
    current?: Current,
  ) => Promise<void>;
  /** Watch for input from Hand back until the fill takes over or the request falls through. */
  readonly handBack: (
    application: number,
    ready: () => Promise<{ link: string | null; current: Current } | undefined>,
  ) => Promise<void>;
  /** Runs a first or look-again turn, then the fit turn when it is due. */
  readonly turnThenFit: (scope: TurnScope) => Promise<void>;
  /** The person's Stop: the turn at work ends, and the run keeps that the person stopped it. */
  readonly stop: (application: number) => Promise<void>;
  /** The person's Stop on one helper of the turn at work, which goes on without it. */
  readonly stopHelper: (application: number, helper: number) => Promise<void>;
  /** The number of the latest move the person made of each application, counted as each arrives. */
  readonly moves: Map<number, number>;
  /** Where each application the person archived stood before, for as long as the app runs. */
  readonly archivedFrom: Map<number, Place>;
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
  /** A button names its fill. Browser navigation takes the tab from its current driver. */
  readonly takeControl: (move?: Moved) => Promise<void>;
  readonly browserActivity: () => ReturnType<typeof browserActivityOf>;
  /**
   * Whether no turn is at work, or the tab the one that drives it is the person's: they took it,
   * the agent handed it over, or a button the guard refused gave it to them. A turn that does not
   * drive the tab still counts, as a first turn moves it without driving it.
   */
  readonly personDrives: () => boolean;
  /**
   * The application whose line shows a form the guard refused now (ARCHITECTURE §4.4): the one
   * whose turn drives the tab, or, while no turn works, the one whose turn last used it. Undefined
   * while a turn that never drives the tab works, a fit or tailoring turn or a job link's before
   * its handoff, so the form is cancelled.
   */
  readonly heldFor: (tabId?: number) => number | undefined;
  readonly runForHold: (application: number) => { run: number | undefined; working: boolean };
  /** Gives the person the tab `application`'s turn drives (or all when omitted), for a form on `tabId`. */
  readonly givePersonTab: (application?: number, tabId?: number) => void;
  /** Gives the person the tab of `application`'s turn still starting, as their Send it does. */
  readonly sentByPerson: (application: number) => void;
}

/** Starts the turn's run, tools and fiber. A step that fails ends the run before it rises. */
async function begin(runs: Runs, scope: AnyScope, agent: RunAgent): Promise<Begun> {
  const { options } = runs;
  const { workspace, changed } = options;
  const harnessId = harnessOf(agent);
  const run = await workspace(startRun(scope.application, harnessId));
  const made: Made = "handBack" in scope && scope.handBack ? { owner: scope.handBack } : {};
  const turnOver = new AbortController();
  closeQuestion(runs, scope.application);
  try {
    await runBegan(runs, scope, made, { run, over: turnOver.signal });
    changed(scope.application);
    await workspace(addRunEvent(run, agentUsed(agent)));
    // Snapshot ownSetup once per run so the recorded badge and launched Codex mode always match.
    // A locked turn runs so for everyone, so it never carries the mark (owner, 2026-12-08, and
    // Questions 72 and 104).
    const onSite = await workspace(onEmployerSite(scope.application));
    const useOwnSetup =
      harnessId === "codex" && !runsLocked(scope, onSite) && options.ownSetup?.() === true;
    if (useOwnSetup) await workspace(addRunEvent(run, { kind: "ownSetup" }));
    const cwd = await mkdtemp(join(options.runs, "job-"));
    made.cwd = cwd;
    const turnRun = { ...scope, run, cwd, ended: turnOver.signal, agent };
    const fiber = await launchTurn(runs, turnRun, made, { over: turnOver, useOwnSetup });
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
        () => (fiber ? runs.ends.stop(fiber) : made.tools?.stop()),
        () => endHelpers(runs, scope.application, made.helpers),
        () => workspace(endRun(run, "failed", stoppedEnd(closedOn(runs, scope)).note)),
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
    if (end.state === "ended" && end.note === undefined && "missingOutput" in scope)
      missing = await scope.missingOutput();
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
      await workspace(endRun(run, ended?.state ?? "failed", note));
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
    if ("stands" in scope && !(await scope.stands())) return undefined;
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
export function nextTurnsOf(runs: Runs, starting: OneAtATime) {
  const { options, working } = runs;
  let latest: { application: number; continuing: boolean } | undefined;
  const stillCurrent = (application: number): Current => {
    const before = latest;
    const control = runs.control.get(application);
    const still = () =>
      runs.control.get(application) === control &&
      (latest === before || (latest?.application === application && !latest.continuing));
    return Object.assign(still, { unsent: unsentSince(runs, application) });
  };
  // A later turn may already have stopped by the time the old tools finish closing.
  const pending = new Map<number, { application: number }>();
  const queued = async (scope: AnyScope, when: () => boolean, continuing = false) => {
    const { application } = scope;
    const request = { application, continuing };
    // A start its provider check stops takes nothing over, so it leaves the latest request as it was.
    const turn = queuedTurn(runs, starting, scope, {
      when,
      claim: () => {
        latest = request;
        pending.set(application, request);
      },
    });
    try {
      return (await turn) && !runs.quitting.now && pending.get(application) === request;
    } finally {
      if (pending.get(application) === request) pending.delete(application);
    }
  };
  const anyWorking = () =>
    working.size > 0 || [...runs.driven.keys()].some((id) => activityOf(runs, id).working);
  const next: NextTurns = {
    workspace: options.workspace,
    folder: options.folder,
    changed: options.changed,
    playbooks: options.playbooks,
    appLanguage: options.appLanguage,
    underWay: runs.quitting.turns,
    runTurn: (scope) => queued(scope, () => true),
    runIfIdle: (scope) =>
      queued(scope, () => idleFor(runs, scope, anyWorking), "sequence" in scope),
  };
  const unlessAtWork = (current: Current, handBack?: Driven): NextTurns => ({
    ...next,
    runTurn: (scope) => {
      const asked = { ...scope, unsent: current.unsent };
      const fill = handBack && "fillSite" in scope ? { ...asked, handBack } : asked;
      return queued(fill, () => freeFor(runs, scope, handBack) && current());
    },
  });
  const retry = (current: Current): NextTurns => ({
    ...next,
    runTurn: (scope) => {
      const free = () => current() && !activityOf(runs, scope.application).working;
      return queued({ ...scope, unsent: current.unsent }, () => !("fillSite" in scope) || free());
    },
  });
  return { next, unlessAtWork, stillCurrent, retry, anyWorking };
}

/** The runs of every application, one turn at a time, since the app has one tab. */
export function jobRuns(options: JobRunOptions): JobRuns {
  const readers = tabReaders(options);
  const runs = sharedRuns(options, readers);
  const starting = oneAtATime();
  const turns = nextTurnsOf(runs, starting);
  const { next, unlessAtWork, stillCurrent, retry, anyWorking } = turns;
  const { kept, ...resumes } = resumed(runs, turns);
  return withGoing(runs, {
    ...startsOf(next, options.agentOf),
    goOn: (application, link, confirmed, current = stillCurrent(application)) => {
      const again = retry(current);
      return goOn(confirmed ? confirmedTurns(again, confirmed) : again, application, link);
    },
    goOnUnlessAtWork: (application, link, current) =>
      goOn(unlessAtWork(current), application, link),
    ...resumes,
    handBack: (id, ready) => watchHandBack(runs, id, ready, unlessAtWork),
    turnThenFit: (scope) => turnThenFit(next, scope),
    stop: (id) => stopByPerson(runs, id),
    stopHelper: async (id, helper) => runs.helpers.get(id)?.stopOne(helper),
    moves: new Map(),
    archivedFrom: new Map(),
    leaveWork: (application, move, latest) =>
      starting.inTurn(() => leaveWork(runs, application, move, latest)),
    settle: (application) =>
      cleanup([
        () => cancelWaiting(runs, application),
        () => settleClosed(runs, starting, application),
      ]),
    working: (application) => runs.working.has(application),
    answeredAtWork: (id, current) => answeredAtWork(runs, id, current),
    anyWorking,
    answerProvider: (application, ready) => answerProvider(runs, application, ready, retry),
    answerSite: (application, answer) => kept(application, answerSite(application, answer)),
    chooseCv: (application, cv, language) => kept(application, chooseCv(application, cv, language)),
    skip: (application) => kept(application, skipFit(application)),
    takeControl: (move) => takeControl(runs, move),
    ...steeringOf(runs),
    browserActivity: () => {
      options.checkActivity?.();
      return browserActivityOf(runs);
    },
    ...tabUsers(readers),
    runForHold: (id) => heldRun(runs, id),
    personDrives: () => personDrives(runs),
    ...heldTabs(runs, () => readers.currentApplication()),
    ...endings(runs, starting),
  });
}
