// The run a job link or a company and role starts, in the main process (ARCHITECTURE §5, steps 1
// to 5): the application and its runs in the workspace, and each turn on the person's Codex, which
// the person can stop. job-tools.ts holds what a turn works with.
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Filling } from "@applycalm/browser-engine/guard/navigate";
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import { dropForms } from "@applycalm/browser-engine/held";
import type { TabOwner } from "@applycalm/browser-engine/owner";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { type AgentChoice, agentChoiceOf } from "@applycalm/core/agent-choices";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { chooseCv, skipFit } from "@applycalm/core/fit";
import { stopChildRuns } from "@applycalm/core/helpers";
import { closedBeforeApplying } from "@applycalm/core/postings";
import { addRunEvent, answerSite, employerRoute, endRun, startRun } from "@applycalm/core/runs";
import type { Harness, HarnessTurn } from "@applycalm/harness-bridge/harness";
import type { Playbook } from "@applycalm/harness-bridge/playbooks";
import type { BrowserRun } from "@applycalm/harness-bridge/tools/browser";
import type { HelperRunner } from "@applycalm/harness-bridge/tools/helpers";
import type { ToolServer } from "@applycalm/harness-bridge/tools/server";
import type { WebContents } from "electron";
import { Effect, Fiber } from "effect";
import { providerStore } from "./codex-provider.ts";
import type { ConfirmedProvider } from "./cv-import-run.ts";
import type { PickedCodex } from "./import-harness.ts";
import type { ManagedHelperRunner } from "./job-helpers.ts";
import { confirmedTurns, goOn, type NextTurns, turnThenFit } from "./job-next.ts";
import { type StartResult, startJob, startSent } from "./job-start.ts";
import { readerManager } from "./job-readers.ts";
import { searchEnd, type SearchScope } from "./job-search.ts";
import { type Driven, type Made, type Runs, tookControl, turnWork } from "./job-tools.ts";
import { type StoppedBy, stoppedFor, turnEnd } from "./job-turn-end.ts";
import { type OneAtATime, oneAtATime } from "./one-at-a-time.ts";
import { turnEnds } from "./turn-ends.ts";
import {
  acceptsConfirmation,
  agentUsed,
  type ProviderAsk,
  type RunAgent,
  setupOf,
} from "./run-agent.ts";
import type { Workspace } from "./workspace.ts";
import type { Language } from "../shared/settings.ts";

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
  /** The app's language, as Settings holds it when a turn starts: the agent writes to the person in it. */
  readonly appLanguage: () => Language;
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
  readonly link: string;
  /**
   * What the agent is told, or how to read it once the turn is at work: what the person wrote, so
   * a message kept while the turn waited to start is in it, or what may take seconds to read. The
   * turn keeps its place among the others meanwhile, and Stop ends the reading.
   */
  readonly turn: TurnWords | ((signal: AbortSignal) => Promise<TurnWords>);
  readonly tools?: (made: TurnTools) => Promise<ToolServer>;
  /**
   * A fill turn's site, read at each of its moves: the turn holds the profile, so its tab opens the
   * job link, the form the person confirmed and pages on the sites they confirmed (ARCHITECTURE §4.4).
   */
  readonly fillSite?: () => Promise<Filling>;
}

/** A turn of an application's run: one on the job's link, or the search for that link. */
export type AnyScope = (TurnScope | SearchScope) & { readonly confirmedFile?: string };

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
  readonly cwd: string;
  readonly fiber: Fiber.Fiber<string, unknown>;
  /** Ends the turn for its tools, before its end is kept. */
  readonly turnOver: AbortController;
  /** Who drives the tab, when the turn drives it. */
  readonly owner: Driven | undefined;
  /** Helper runner to drain when the turn ends, if this turn enabled helper delegation. */
  readonly helpers: ManagedHelperRunner | undefined;
  readonly agent: RunAgent;
}

export interface JobRuns {
  readonly start: (sent: string, roleTitle?: string | null) => Promise<StartResult>;
  /** Starts what the message box of a new application sent: a link's run, or a search for words. */
  readonly send: (sent: string) => Promise<StartResult>;
  /** Runs the turn the application is due, as Try again does (job-next.ts). */
  readonly goOn: (
    application: number,
    link: string | null,
    confirmedFile?: string,
  ) => Promise<void>;
  /**
   * Runs the turn the application is due, as `goOn` does, unless a turn of it is at work as the
   * turn would start: two messages or answers sent at once start one turn, and the next reads both.
   */
  readonly goOnUnlessAtWork: (
    application: number,
    link: string | null,
    current?: () => boolean,
  ) => Promise<void>;
  /** A later turn on another application takes precedence over a send still reading a file. */
  readonly stillCurrent: (application: number) => () => boolean;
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

/** Stops watching the tab for a turn that drove it, once the turn has ended. */
function stopDriving(runs: Runs, application: number, driven: Driven | undefined): void {
  driven?.owner.stop();
  if (driven !== undefined && runs.driven.get(application) === driven)
    runs.driven.delete(application);
}

/** Starts the turn's run, tools and fiber. A step that fails ends the run before it rises. */
async function begin(runs: Runs, scope: AnyScope, agent: RunAgent): Promise<Begun | undefined> {
  const { options, working } = runs;
  const { workspace, changed } = options;
  // One application is worked on at a time (PRD §2), so another's turn gives way, and says why.
  const others = [...working].filter(([application]) => application !== scope.application);
  for (const [, fiber] of others)
    runs.stoppedBy.set(fiber, stoppedFor(runs.stoppedBy.get(fiber), "otherApplication"));
  await Promise.all([...working.values()].map((fiber) => runs.ends.stop(fiber)));
  const run = await workspace(startRun(scope.application, agent.openCode ? "opencode" : "codex"));
  changed(scope.application);
  const made: Made = {};
  const turnOver = new AbortController();
  try {
    await workspace(addRunEvent(run, agentUsed(agent)));
    // Snapshot ownSetup once per run so the recorded badge and launched Codex mode always match.
    // A locked turn runs so for everyone, so it never carries the mark (owner, 2026-12-08, and
    // Questions 72 and 104).
    const onSite = await workspace(onEmployerSite(scope.application));
    const useOwnSetup =
      !agent.openCode && !runsLocked(scope, onSite) && options.ownSetup?.() === true;
    if (useOwnSetup) await workspace(addRunEvent(run, { kind: "ownSetup" }));
    const cwd = await mkdtemp(join(options.runs, "job-"));
    made.cwd = cwd;
    const turnRun = { ...scope, run, cwd, ended: turnOver.signal, agent };
    const work = await turnWork(runs, turnRun, made);
    const confirmed = agent.openCode ? undefined : await providerStore(agent.providerFile).read();
    const harness = options.harness(confirmed, useOwnSetup, setupOf(agent));
    const fiber = Effect.runFork(work(harness));
    const { tools, owner, helpers } = made;
    runs.ends.keep(fiber, { over: turnOver, tools });
    working.set(scope.application, fiber);
    // The page learns the turn is at work, so it shows Stop.
    changed(scope.application);
    return { run, cwd, fiber, turnOver, owner, helpers, agent };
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
async function finish(runs: Runs, scope: AnyScope, begun: Begun): Promise<boolean> {
  const { run, cwd, fiber, helpers } = begun;
  const { workspace, changed } = runs.options;
  try {
    const exit = await Effect.runPromise(Fiber.await(fiber));
    begun.turnOver.abort();
    stopDriving(runs, scope.application, begun.owner);
    // A search that ended well ends its run by the page it named, or by why it named none.
    const ended = await ending(
      async () => {
        const end = turnEnd(exit, runs.stoppedBy.get(fiber));
        return "search" in scope
          ? searchEnd(scope, run, end, begun.agent.openCode !== undefined)
          : end;
      },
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
    try {
      await runs.ends.close(fiber);
    } finally {
      await helpers?.stop();
      await workspace(stopChildRuns(run)).catch(() => undefined);
      await rm(cwd, { recursive: true, force: true });
      changed(scope.application);
    }
  }
}

type Stopping = Pick<Runs, "working" | "stoppedBy" | "ends">;

/** Ends the turn of `application` at work, kept as stopped `by` the person or the posting watch. */
async function stopTurn(runs: Stopping, application: number, by: StoppedBy): Promise<void> {
  const fiber = runs.working.get(application);
  if (fiber === undefined) return;
  runs.stoppedBy.set(fiber, stoppedFor(runs.stoppedBy.get(fiber), by));
  await runs.ends.stop(fiber);
}

/** Ends the turn of `application`, whose posting closed, as `JobRuns.settle` says. */
export async function settleClosed(
  runs: Stopping,
  starting: OneAtATime,
  application: number,
): Promise<void> {
  // Another start may itself be waiting for the current turn to save its stop reason.
  const current = runs.working.get(application);
  await Promise.all([stopTurn(runs, application, "postingClosed"), starting.idle()]);
  if (runs.working.get(application) !== current) await stopTurn(runs, application, "postingClosed");
  dropForms(tabOwners.tabsOfOwner(application));
  tabOwners.forgetOwner(application);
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
async function queuedTurn(runs: Runs, starting: OneAtATime, scope: AnyScope, when: () => boolean) {
  const turn = startedTurn(runs, starting, scope, when);
  runs.quitting.turns.add(turn);
  try {
    return await turn;
  } finally {
    runs.quitting.turns.delete(turn);
  }
}

/** The steps of `queuedTurn`. */
async function startedTurn(runs: Runs, starting: OneAtATime, scope: AnyScope, when: () => boolean) {
  const { workspace } = runs.options;
  const started = await starting.inTurn(async () => {
    if (runs.quitting.now) return undefined;
    if (await workspace(closedBeforeApplying(scope.application))) return undefined;
    if (!AT_WORK.includes(await workspace(statusOf(scope.application)))) return undefined;
    // A stale confirmation must not displace another application's turn.
    const agent = runs.options.agentOf(await workspace(agentChoiceOf(scope.application)));
    if (!acceptsConfirmation(agent, scope.confirmedFile)) return undefined;
    return when() ? begin(runs, scope, agent) : undefined;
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

/**
 * The turns of `runs`, each started once every start queued in `starting` before it has run: when
 * asked, when no turn works, or when no turn of its own application works. Each is asked in the
 * queue, as the turn would start, so a turn started since counts.
 */
function nextTurnsOf(runs: Runs, starting: OneAtATime) {
  const { options, working } = runs;
  let latest: { application: number } | undefined;
  const stillCurrent = (application: number) => {
    const before = latest;
    return () => latest === before || latest?.application === application;
  };
  const queued = (scope: AnyScope, when: () => boolean) =>
    queuedTurn(runs, starting, scope, () => {
      if (!when()) return false;
      latest = { application: scope.application };
      return true;
    });
  const next: NextTurns = {
    workspace: options.workspace,
    folder: options.folder,
    changed: options.changed,
    playbooks: options.playbooks,
    appLanguage: options.appLanguage,
    runTurn: (scope) => queued(scope, () => true),
    runIfIdle: (scope) => queued(scope, () => working.size === 0),
  };
  const unlessAtWork = (current?: () => boolean): NextTurns => ({
    ...next,
    runTurn: (scope) =>
      queued(scope, () => !working.has(scope.application) && (current === undefined || current())),
  });
  return { next, unlessAtWork, stillCurrent };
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
  const { next, unlessAtWork, stillCurrent } = nextTurnsOf(runs, starting);
  const kept = async (application: number, change: Parameters<Workspace>[0]) => {
    await workspace(change);
    changed(application);
  };
  return {
    start: (sent, roleTitle) => startJob(next, sent, roleTitle),
    send: (sent) => startSent(next, sent),
    goOn: (application, link, confirmedFile) =>
      goOn(confirmedFile ? confirmedTurns(next, confirmedFile) : next, application, link),
    goOnUnlessAtWork: (application, link, current) =>
      goOn(unlessAtWork(current), application, link),
    stillCurrent,
    turnThenFit: (scope) => turnThenFit(next, scope),
    stop: (application) => stopTurn(runs, application, "byPerson"),
    leaveWork: (application, move, latest) =>
      starting.inTurn(() => leaveWork(runs, application, move, latest)),
    settle: (application) => settleClosed(runs, starting, application),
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
async function ending<A>(read: () => Promise<A>, fail: () => Promise<void>): Promise<A> {
  try {
    return await read();
  } catch (error) {
    await fail();
    throw error;
  }
}
