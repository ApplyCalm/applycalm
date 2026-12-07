// The run a job link starts, in the main process (ARCHITECTURE §5, steps 1 to 5): the application
// and its runs in the workspace, the run's tools on the app's one tab, and each turn on the
// person's Codex, which the person can stop.
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { dropForms } from "@applycalm/browser-engine/held";
import { agentDrives, type TabOwner } from "@applycalm/browser-engine/owner";
import { type PageReader } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { type AgentChoice, agentChoiceOf } from "@applycalm/core/agent-choices";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { handedOver } from "@applycalm/core/fill";
import { chooseCv, skipFit } from "@applycalm/core/fit";
import { stopChildRuns } from "@applycalm/core/helpers";
import { closedBeforeApplying } from "@applycalm/core/postings";
import { addRunEvent, answerSite, endRun, startRun } from "@applycalm/core/runs";
import type { Harness, HarnessTurn } from "@applycalm/harness-bridge/harness";
import type { Playbook } from "@applycalm/harness-bridge/playbooks";
import type { BrowserRun } from "@applycalm/harness-bridge/tools/browser";
import { startRunTools, type ToolServer } from "@applycalm/harness-bridge/tools/server";
import type { WebContents } from "electron";
import { Effect, Fiber } from "effect";
import { providerStore } from "./codex-provider.ts";
import type { ConfirmedProvider } from "./cv-import-run.ts";
import type { PickedCodex } from "./import-harness.ts";
import { browserRun, type TurnRun } from "./job-browser.ts";
import { createHelperRunner, type ManagedHelperRunner } from "./job-helpers.ts";
import { goOn, type NextTurns, turnThenFit } from "./job-next.ts";
import { type StartResult, startJob } from "./job-start.ts";
import { readerManager } from "./job-readers.ts";
import { type StoppedBy, turnEnd } from "./job-turn-end.ts";
import { type OneAtATime, oneAtATime } from "./one-at-a-time.ts";
import { type TurnEnds, turnEnds } from "./turn-ends.ts";
import { agentUsed, type ProviderAsk, type RunAgent, setupOf } from "./run-agent.ts";
import type { Workspace } from "./workspace.ts";

export interface JobRunOptions {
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
  readonly drive: () => TabOwner;
}

/**
 * One turn of an application's run: the job link, what the agent is told, and its own tools when
 * it has them, as tailoring and filling do. Without them it has the run's tools.
 */
export interface TurnScope {
  readonly application: number;
  readonly link: string;
  readonly turn: Pick<HarnessTurn, "prompt" | "compactPrompt" | "task">;
  readonly tools?: (made: TurnTools) => Promise<ToolServer>;
}

// How long the harness waits for one of ApplyCalm's tools. Reading a slow page takes the longest.
const TOOL_TIMEOUT_SEC = 120;

/** A turn that started: its run, its folder, its tool server and the fiber of the harness. */
interface Begun {
  readonly run: number;
  readonly cwd: string;
  readonly tools: ToolServer;
  readonly fiber: Fiber.Fiber<string, unknown>;
  /** Ends the turn for its tools, before its end is kept. */
  readonly turnOver: AbortController;
  /** Who drives the tab, when the turn drives it. */
  readonly owner: Driven | undefined;
  /** Helper runner to drain when the turn ends, if this turn enabled helper delegation. */
  readonly helpers: ManagedHelperRunner | undefined;
  readonly agent: RunAgent;
}

/** The tab's owner for the run `run` of a turn that drives it. */
interface Driven {
  readonly run: number;
  readonly owner: TabOwner;
}

export interface JobRuns {
  readonly start: (sent: string, roleTitle?: string | null) => Promise<StartResult>;
  /** Runs the turn the application is due, as Try again does (job-next.ts). */
  readonly goOn: (application: number, link: string) => Promise<void>;
  /** Runs a first or look-again turn, then the fit turn when it is due. */
  readonly turnThenFit: (scope: TurnScope) => Promise<void>;
  /** The person's Stop: the turn at work ends, and the run keeps that the person stopped it. */
  readonly stop: (application: number) => Promise<void>;
  /**
   * The person's move of `application` out of work: once every turn queued before has begun, its
   * turn ends as their Stop ends it, and `move` is kept before a turn queued after asks to start.
   * A later move of theirs, which `latest` tells of, leaves the turn and the status as it made them.
   * Gives whether `move` was kept.
   */
  readonly leaveWork: (
    application: number,
    move: () => Promise<void>,
    latest: () => boolean,
  ) => Promise<boolean>;
  /**
   * Ends the turn of `application`, whose posting closed before the person applied, and one still
   * starting (ARCHITECTURE §6.3). The posting is kept closed first, so no turn starts after.
   */
  readonly settle: (application: number) => Promise<void>;
  /** Whether a turn of `application` is at work now. */
  readonly working: (application: number) => boolean;
  /** Whether any application's turn is at work now. */
  readonly anyWorking: () => boolean;
  /** The provider the last turn of `application` asked about, with its account's file. */
  readonly asked: (application: number) => ProviderAsk | undefined;
  readonly answerSite: (
    application: number,
    answer: { readonly domain: string; readonly confirmed: boolean },
  ) => Promise<void>;
  /** The person's Tailor and fill on the fit card, with the CV they kept. */
  readonly chooseCv: (application: number, cv: number) => Promise<void>;
  /** The person's Skip on the fit card. */
  readonly skip: (application: number) => Promise<void>;
  /**
   * The person's Take control: the tab is theirs, and the turn that drives it ends. With no
   * application, whichever turn drives a tab not yet theirs, as the browser bar cannot tell.
   */
  readonly takeControl: (application?: number) => Promise<void>;
  /** Whether the turn of `application` at work drives the tab, as a fill turn does. */
  readonly drives: (application: number) => boolean;
  /** Whether the tab the turn of `application` drives is the person's, though the turn works. */
  readonly personsTab: (application: number) => boolean;
  /** The application owning `tabId` (child tab or primary), or undefined when none did since start. */
  readonly tabUser: (tabId?: number) => number | undefined;
  /**
   * Whether no turn is at work, or the tab the one that drives it is the person's: they took it,
   * the agent handed it over, or a button the guard refused gave it to them. A turn that does not
   * drive the tab still counts, as a first turn moves it without driving it.
   */
  readonly personDrives: () => boolean;
  /**
   * The application whose line shows a form the guard refused now (ARCHITECTURE §4.4): the one
   * whose turn drives the tab, or, while no turn works, the one whose turn last used it. Undefined
   * while a turn that never drives the tab works, a job link's, fit or tailoring turn, as it never
   * hands the tab over, so the form is cancelled.
   */
  readonly heldFor: (tabId?: number) => number | undefined;
  /** Gives the person the tab `application`'s turn drives (or all when omitted). */
  readonly givePersonTab: (application?: number) => void;
  /** Ends every turn, waits until each one's end is kept, Codex gone, and starts none after. */
  readonly quit: () => Promise<void>;
}

/** What every turn of the runs shares. */
interface Runs {
  readonly options: JobRunOptions;
  /** The fiber of each application's turn at work. */
  readonly working: Map<number, Fiber.Fiber<string, unknown>>;
  /** The provider each application's last turn asked about, and where its account keeps one. */
  readonly asked: Map<number, ProviderAsk>;
  /** How the person stopped each turn they stopped. Any other turn stopped was for a newer one. */
  readonly stoppedBy: WeakMap<Fiber.Fiber<string, unknown>, StoppedBy>;
  /** Each turn's end for its tools, which every stop of a turn goes through. */
  readonly ends: TurnEnds;
  /** Who drives the tab, for each application whose turn at work drives it. */
  readonly driven: Map<number, Driven>;
  readonly readerFor: (application: number) => Promise<PageReader>;
  /** Whether the app quits, and every turn asked for and not yet over, which a quit waits for. */
  readonly quitting: { now: boolean; readonly turns: Set<Promise<boolean>> };
}

/**
 * The person took the tab the turn of `application` drives, by a click or key in it, by the
 * browser bar or by Take control, so the turn ends. A turn that handed the tab over ends by itself.
 */
async function tookControl(runs: Runs, application: number, driven: Driven): Promise<void> {
  // Before the turn has ended, the tab is already the person's: a form they send opens.
  driven.owner.toPerson();
  if (runs.driven.get(application) !== driven) return;
  // The turn that drives the tab now is the one to stop, not one that starts while this waits.
  const fiber = runs.working.get(application);
  if (fiber === undefined) return;
  if (await runs.options.workspace(handedOver(driven.run))) return;
  if (runs.working.get(application) !== fiber) return;
  runs.stoppedBy.set(fiber, "tookControl");
  await runs.ends.stop(fiber);
}

/** Stops watching the tab for a turn that drove it, once the turn has ended. */
function stopDriving(runs: Runs, application: number, driven: Driven | undefined): void {
  driven?.owner.stop();
  if (driven !== undefined && runs.driven.get(application) === driven)
    runs.driven.delete(application);
}

/** The turn's own tools, or every tool of the run, on the application's tab. */
async function toolsOf(
  runs: Runs,
  scope: TurnRun,
  made: { owner?: Driven; helpers?: ManagedHelperRunner },
): Promise<ToolServer> {
  const { options } = runs;
  const { application, run } = scope;
  // A turn that uses the tab drops every form still held, as each keeps the tab loading and holds
  // its reads (§4.4).
  const browser = async () => {
    dropForms();
    return browserRun(options, await runs.readerFor(application), scope);
  };
  if (scope.tools === undefined) {
    const helpers = createHelperRunner({
      workspace: options.workspace,
      folder: options.folder,
      runs: options.runs,
      // A helper sends the application's text through the account its turn runs with.
      harness: (confirmed) => options.harness(confirmed, false, setupOf(scope.agent)),
      providers: providerStore(scope.agent.providerFile),
      application,
      parentRun: run,
      ended: scope.ended,
      onChanged: () => options.changed(application),
    });
    made.helpers = helpers;
    return startRunTools(
      { folder: options.folder, application, run },
      await browser(),
      () => options.changed(application),
      helpers,
    );
  }
  const drive = () => {
    const owner = agentDrives(options.tab(), () => {
      void tookControl(runs, application, driven);
    });
    const driven: Driven = { run, owner };
    runs.driven.set(application, driven);
    made.owner = driven;
    return owner;
  };
  return scope.tools({ run, browser, drive });
}

/** Starts the turn's run, tools and fiber. A step that fails ends the run before it rises. */
async function begin(runs: Runs, scope: TurnScope): Promise<Begun> {
  const { options, working } = runs;
  const { workspace, changed } = options;
  await Promise.all([...working.values()].map((fiber) => runs.ends.stop(fiber)));
  // Read once: a pick made while the turn works waits for the next turn, as in T3 Code.
  const agent = options.agentOf(await workspace(agentChoiceOf(scope.application)));
  const run = await workspace(startRun(scope.application, "codex"));
  changed(scope.application);
  const made: {
    cwd?: string;
    tools?: ToolServer;
    owner?: Driven;
    helpers?: ManagedHelperRunner;
  } = {};
  const turnOver = new AbortController();
  try {
    await workspace(addRunEvent(run, agentUsed(agent)));
    // Snapshot ownSetup once per run so the recorded badge and launched Codex mode always match.
    const useOwnSetup = options.ownSetup?.() === true;
    if (useOwnSetup) await workspace(addRunEvent(run, { kind: "ownSetup" }));
    const cwd = await mkdtemp(join(options.runs, "job-"));
    made.cwd = cwd;
    const turnRun = { ...scope, run, cwd, ended: turnOver.signal, agent };
    const tools = await toolsOf(runs, turnRun, made);
    made.tools = tools;
    const confirmed = await providerStore(agent.providerFile).read();
    const harness = options.harness(confirmed, useOwnSetup, setupOf(agent));
    const server = { ...tools, toolTimeoutSec: TOOL_TIMEOUT_SEC };
    // Each answer the agent gives shows in the feed as it comes (PROGRESS, Questions 21).
    const said = async (words: string) => {
      await workspace(addRunEvent(run, { kind: "agent", text: words }));
      changed(scope.application);
    };
    const fiber = Effect.runFork(harness.runTurn({ ...scope.turn, cwd, server, said }));
    runs.ends.keep(fiber, { over: turnOver, tools });
    working.set(scope.application, fiber);
    // The page learns the turn is at work, so it shows Stop.
    changed(scope.application);
    return { run, cwd, tools, fiber, turnOver, owner: made.owner, helpers: made.helpers, agent };
  } catch (error) {
    turnOver.abort();
    stopDriving(runs, scope.application, made.owner);
    await made.tools?.stop();
    await made.helpers?.stop();
    await workspace(endRun(run, "failed", { kind: "ended", reason: "stopped" }));
    await workspace(stopChildRuns(run)).catch(() => undefined);
    if (made.cwd !== undefined) await rm(made.cwd, { recursive: true, force: true });
    changed(scope.application);
    throw error;
  }
}

/**
 * Waits for the turn's end and keeps it, and answers whether it ended with its work done. An error
 * of the app's own ends the run, then rises.
 */
async function finish(runs: Runs, scope: TurnScope, begun: Begun): Promise<boolean> {
  const { run, cwd, tools, fiber, helpers } = begun;
  const { workspace, changed } = runs.options;
  try {
    const exit = await Effect.runPromise(Fiber.await(fiber));
    begun.turnOver.abort();
    stopDriving(runs, scope.application, begun.owner);
    const ended = await ending(
      () => turnEnd(exit, runs.stoppedBy.get(fiber)),
      () => workspace(endRun(run, "failed")),
    );
    if (ended.state === "failed" && ended.provider !== undefined) {
      runs.asked.set(scope.application, {
        provider: ended.provider,
        account: begun.agent.account,
        file: begun.agent.providerFile,
      });
    }
    await workspace(endRun(run, ended.state, ended.note));
    return ended.state === "ended" && ended.note === undefined;
  } finally {
    stopDriving(runs, scope.application, begun.owner);
    // A newer turn of the application may have started since, and it stays at work.
    if (runs.working.get(scope.application) === fiber) runs.working.delete(scope.application);
    await tools.stop();
    await helpers?.stop();
    await workspace(stopChildRuns(run)).catch(() => undefined);
    await rm(cwd, { recursive: true, force: true });
    changed(scope.application);
  }
}

/** Ends the turn of `application` at work, kept as stopped `by` the person or the posting watch. */
async function stopTurn(runs: Runs, application: number, by: StoppedBy): Promise<void> {
  const fiber = runs.working.get(application);
  if (fiber === undefined) return;
  runs.stoppedBy.set(fiber, by);
  await runs.ends.stop(fiber);
}

/** The person's move of `application` out of work, as `JobRuns.leaveWork` says. */
async function leaveWork(
  runs: Runs,
  application: number,
  move: () => Promise<void>,
  latest: () => boolean,
): Promise<boolean> {
  if (!latest()) return false;
  await stopTurn(runs, application, "byPerson");
  if (!latest()) return false;
  // Out of work, as after a closed posting, no form held is the person's to send (§4.4). A move
  // from one status out of work to another, or one that fails, drops none.
  const leaving = AT_WORK.includes(await runs.options.workspace(statusOf(application)));
  await move();
  if (leaving) {
    dropForms(tabOwners.tabsOfOwner(application));
    tabOwners.forgetOwner(application);
  }
  return true;
}

/**
 * The person's Take control on the turn of `application`, if it drives the tab. With none, the
 * browser bar's: on each turn whose tab is not the person's yet, as a click in the tab would be.
 */
async function takeControl(runs: Runs, application?: number): Promise<void> {
  const turns = [...runs.driven].filter(([id, { owner }]) =>
    application === undefined ? !owner.isPersons() : id === application,
  );
  await Promise.all(turns.map(([id, driven]) => tookControl(runs, id, driven)));
}

/** The application whose line shows a form held now on `tabId`, given the last primary-tab user. */
function heldFor(runs: Runs, lastUser: number | undefined, tabId?: number): number | undefined {
  if (tabId !== undefined && tabOwners.isChild(tabId)) {
    const owner = tabOwners.ownerOf(tabId);
    if (owner === undefined) return undefined;
    return !runs.working.has(owner) || runs.driven.has(owner) ? owner : undefined;
  }
  const [driving] = runs.driven.keys();
  if (driving !== undefined) return driving;
  return runs.working.size === 0 ? lastUser : undefined;
}

/** Gives the person the tab `application`'s turn drives (or all when omitted), and tells the page. */
function givePersonTab(runs: Runs, application?: number): void {
  if (application !== undefined) {
    const driven = runs.driven.get(application);
    if (driven === undefined) return;
    driven.owner.toPerson();
    runs.options.changed(application);
    return;
  }
  for (const [id, driven] of runs.driven) {
    driven.owner.toPerson();
    runs.options.changed(id);
  }
}

/** Whether no turn is at work, or the tab a turn drives is the person's, as its owner says. */
const personDrives = (runs: Runs): boolean =>
  runs.working.size === 0 || [...runs.driven.values()].some((driven) => driven.owner.isPersons());

/**
 * Starts the turn of `scope` once every step queued before it has run, so a second press cannot
 * start a turn the first one misses, and answers whether it ended with its work done. `when` is
 * asked just before. A posting closed before the person applied starts none (ARCHITECTURE §6.3),
 * nor an application not at work, nor any once the app quits, which waits until the turn is over.
 */
async function queuedTurn(runs: Runs, starting: OneAtATime, scope: TurnScope, when: () => boolean) {
  const turn = startedTurn(runs, starting, scope, when);
  runs.quitting.turns.add(turn);
  try {
    return await turn;
  } finally {
    runs.quitting.turns.delete(turn);
  }
}

/** The steps of `queuedTurn`. */
async function startedTurn(
  runs: Runs,
  starting: OneAtATime,
  scope: TurnScope,
  when: () => boolean,
) {
  const { workspace } = runs.options;
  const started = await starting.inTurn(async () => {
    if (runs.quitting.now) return undefined;
    if (await workspace(closedBeforeApplying(scope.application))) return undefined;
    if (!AT_WORK.includes(await workspace(statusOf(scope.application)))) return undefined;
    return when() ? begin(runs, scope) : undefined;
  });
  if (started === undefined) return false;
  return finish(runs, scope, started);
}

/** Ends every turn as the app quits, as `JobRuns.quit` says. */
async function quitRuns(runs: Runs, starting: OneAtATime): Promise<void> {
  runs.quitting.now = true;
  // A turn that was starting is at work once the queue is idle, and is stopped with the rest.
  await starting.idle();
  await Promise.all([...runs.working.values()].map((fiber) => runs.ends.stop(fiber)));
  await Promise.allSettled(runs.quitting.turns);
}

/** The runs of every application, one turn at a time, since the app has one tab. */
export function jobRuns(options: JobRunOptions): JobRuns {
  const { workspace, changed } = options;
  const working = new Map<number, Fiber.Fiber<string, unknown>>();
  const readers = readerManager(options.tab);
  const runs: Runs = {
    options,
    working,
    asked: new Map(),
    stoppedBy: new WeakMap(),
    ends: turnEnds(),
    driven: new Map(),
    readerFor: readers.readerFor,
    quitting: { now: false, turns: new Set() },
  };
  const starting = oneAtATime();
  const queued = (scope: TurnScope, when: () => boolean) => queuedTurn(runs, starting, scope, when);
  const next: NextTurns = {
    workspace,
    folder: options.folder,
    changed,
    playbooks: options.playbooks,
    runTurn: (scope) => queued(scope, () => true),
    runIfIdle: (scope) => queued(scope, () => working.size === 0),
  };
  const kept = async (application: number, change: Parameters<Workspace>[0]) => {
    await workspace(change);
    changed(application);
  };
  return {
    start: (sent, roleTitle) => startJob(next, sent, roleTitle),
    goOn: (application, link) => goOn(next, application, link),
    turnThenFit: (scope) => turnThenFit(next, scope),
    stop: (application) => stopTurn(runs, application, "byPerson"),
    leaveWork: (application, move, latest) =>
      starting.inTurn(() => leaveWork(runs, application, move, latest)),
    settle: async (application) => {
      await starting.idle();
      await stopTurn(runs, application, "postingClosed");
      dropForms(tabOwners.tabsOfOwner(application));
      tabOwners.forgetOwner(application);
    },
    working: (application) => working.has(application),
    anyWorking: () => working.size > 0,
    asked: (application) => runs.asked.get(application),
    answerSite: (application, answer) => kept(application, answerSite(application, answer)),
    chooseCv: (application, cv) => kept(application, chooseCv(application, cv)),
    skip: (application) => kept(application, skipFit(application)),
    takeControl: (application) => takeControl(runs, application),
    drives: (application) => runs.driven.has(application),
    personsTab: (application) => runs.driven.get(application)?.owner.isPersons() ?? false,
    tabUser: (tabId) =>
      tabId !== undefined && tabOwners.isChild(tabId)
        ? tabOwners.ownerOf(tabId)
        : readers.currentApplication(),
    personDrives: () => personDrives(runs),
    heldFor: (tabId) => heldFor(runs, readers.currentApplication(), tabId),
    givePersonTab: (application) => givePersonTab(runs, application),
    quit: () => quitRuns(runs, starting),
  };
}

/** `read`'s answer, or, when it throws, `fail` run before the error rises. */
async function ending<A>(read: () => A, fail: () => Promise<void>): Promise<A> {
  try {
    return read();
  } catch (error) {
    await fail();
    throw error;
  }
}
