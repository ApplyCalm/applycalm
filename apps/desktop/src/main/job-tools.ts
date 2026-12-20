// What a turn of a job's run works with (ARCHITECTURE §4.3, §5): the runs' shared state, the tools
// of a turn on the application's tab, and the work its harness runs. A search turn has none of
// ApplyCalm's tools.
import { dropForms } from "@applycalm/browser-engine/held";
import { agentDrives, type TabOwner } from "@applycalm/browser-engine/owner";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { agentChoiceOf } from "@applycalm/core/agent-choices";
import { handedOver } from "@applycalm/core/fill";
import { closedBeforeApplying } from "@applycalm/core/postings";
import { addRunEvent } from "@applycalm/core/runs";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { startRunTools, type ToolServer } from "@applycalm/harness-bridge/tools/server";
import { Effect, type Fiber } from "effect";
import type { BrowserActivity, FillTurnSchema, JobActivity } from "../shared/job.ts";
import { providerForTurn, providerStore } from "./codex-provider.ts";
import { browserRun, type TurnRun } from "./job-browser.ts";
import { createHelperRunner, type ManagedHelperRunner } from "./job-helpers.ts";
import { type Confirmed, goOn, type NextTurns } from "./job-next.ts";
import type { AnyScope, JobRunOptions, JobRuns } from "./job-run.ts";
import type { SearchScope } from "./job-search.ts";
import { type StoppedBy, stoppedFor } from "./job-turn-end.ts";
import {
  agentAfterHandover,
  type RunAgent,
  type ProviderAsk,
  setupOf,
  harnessOf,
  stopFor,
} from "./run-agent.ts";
import { cleanup, type TurnEnds, turnEnds } from "./turn-ends.ts";
import { oneReach } from "./turn-reach.ts";
import { type FillControl, fillOwner, formHeld } from "./fill-control.ts";

// How long the harness waits for one of ApplyCalm's tools. Reading a slow page takes the longest.
const TOOL_TIMEOUT_SEC = 120;

/** Hand back can give the agent the tab before the workspace has a run for it. */
export interface Driven {
  run: "waiting" | "starting" | "saving" | "continuing" | number;
  readonly turnId: number;
  readonly owner: TabOwner;
  stopped?: "byPerson" | "tookControl";
  pause?: () => Promise<void>;
}

/** What every turn of the runs shares. */
export interface Runs {
  readonly options: JobRunOptions;
  /** The fiber of each application's turn at work. */
  readonly working: Map<number, Fiber.Fiber<string, unknown>>;
  /** A retry must wait until the previous tailoring proposal reaches the workspace. */
  readonly tailoring: Set<number>;
  /** The provider each application's last turn asked about, and where its account keeps one. */
  readonly asked: Map<number, ProviderAsk>;
  /** How the person stopped each turn they stopped. Any other turn stopped was for a newer one. */
  readonly stoppedBy: WeakMap<Fiber.Fiber<string, unknown>, StoppedBy>;
  /** Each turn's end for its tools, which every stop of a turn goes through. */
  readonly ends: TurnEnds;
  /** A fill watches for input before its run owns the page and its forms. */
  readonly driven: Map<number, Driven>;
  /** Each transfer invalidates requests queued before it, even after the person hands back. */
  readonly control: Map<number, FillControl>;
  readonly readerFor: (application: number) => Promise<PageReader>;
  /** Whether the app quits, and every turn asked for and not yet over, which a quit waits for. */
  readonly quitting: { now: boolean; readonly turns: Set<Promise<unknown>> };
}

export function sharedRuns(options: JobRunOptions, readerFor: Runs["readerFor"]): Runs {
  return {
    options,
    working: new Map(),
    tailoring: new Set(),
    asked: new Map(),
    stoppedBy: new WeakMap(),
    ends: turnEnds(),
    driven: new Map(),
    control: new Map(),
    readerFor,
    quitting: { now: false, turns: new Set() },
  };
}

/** The first tab stays open when the person switches applications. Only one turn runs at a time. */
type Activity = Pick<Runs, "working" | "driven" | "stoppedBy">;

export function browserActivityOf(runs: Activity): BrowserActivity {
  for (const [id, turn] of runs.working) {
    if (!runs.driven.has(id) && !runs.stoppedBy.has(turn) && turn.pollUnsafe() === undefined)
      return "reading";
  }
  // Hand back can arrive while a different job still has to finish stopping.
  for (const [application, driven] of runs.driven) {
    if (!driven.owner.isPersons())
      return { application: String(application), turnId: driven.turnId };
  }
  return runs.working.size === 0 && runs.driven.size === 0 ? "idle" : "person";
}

// Stop must still recognise the fill while its result is being saved after the tab is released.
const released = new WeakMap<Fiber.Fiber<string, unknown>, number>();

export function activityOf(
  runs: Pick<Runs, "working" | "driven">,
  application: number,
): JobActivity {
  const watch = runs.driven.get(application);
  const driven = watch?.run === "waiting" && watch.stopped ? undefined : watch;
  const fiber = runs.working.get(application);
  const turnId = driven?.turnId ?? (fiber && (released.get(fiber) ?? fiber.id));
  return {
    ...(turnId === undefined ? {} : { turnId }),
    working: turnId !== undefined,
    drives: driven !== undefined,
    personsTab: driven?.owner.isPersons() ?? false,
  };
}

/** Stops watching the tab for a turn that drove it, once the turn has ended. */
export function stopDriving(
  runs: Pick<Runs, "working" | "driven">,
  application: number,
  driven: Driven | undefined,
): void {
  driven?.owner.stop();
  if (!driven || runs.driven.get(application) !== driven) return;
  const fiber = runs.working.get(application);
  if (fiber) released.set(fiber, driven.turnId);
  runs.driven.delete(application);
}

export async function startAfterHandover<T>(
  runs: Runs,
  scope: AnyScope,
  when: () => boolean,
  begin: (runs: Runs, scope: AnyScope, agent: RunAgent) => Promise<T>,
) {
  const { application, recipient } = scope;
  const { workspace, agentOf, changed } = runs.options;
  let watching = "handBack" in scope ? scope.handBack : undefined;
  const handover = async () => {
    // One uninterrupted fill keeps the same buttons, including clicks already on their way.
    if ("sequence" in scope && scope.sequence?.waiting) watching = scope.sequence.waiting.driven;
    const stopping = stopPrevious(runs, application, watching);
    if ("sequence" in scope && scope.sequence) delete scope.sequence.waiting;
    // An answer or retry can start a fill while another application is still stopping.
    if ("fillSite" in scope && !runs.working.has(application)) {
      try {
        watching ??= watchFill(runs, application);
      } catch (error) {
        await stopping.catch(runs.options.cleanupFailed);
        throw error;
      }
      watching.run = "starting";
    }
    return stopping;
  };
  try {
    const read = async () => agentOf(await workspace(agentChoiceOf(application)));
    const agent = await agentAfterHandover(recipient, read, handover, when);
    if (!agent || runs.quitting.now) return undefined;
    const begun = await begin(runs, watching ? { ...scope, handBack: watching } : scope, agent);
    // Once a run exists, finish owns its cleanup.
    watching = undefined;
    return begun;
  } finally {
    if (watching && typeof watching.run !== "number" && runs.driven.get(application) === watching) {
      stopDriving(runs, application, watching);
      changed(application);
    }
  }
}

async function stopPrevious(runs: Runs, next: number, handBack?: Driven): Promise<void> {
  const { working } = runs;
  // A queued Hand back may still be waiting for a document. It has no fiber to interrupt.
  for (const [application, driven] of runs.driven) {
    if (driven === handBack || working.has(application)) continue;
    stopDriving(runs, application, driven);
    refresh(runs.options, application);
  }
  // One application is worked on at a time (PRD §2), so another's turn gives way, and says why.
  const others = [...working].filter(([application]) => application !== next);
  for (const [id, fiber] of others) {
    runs.stoppedBy.set(fiber, stoppedFor(runs.stoppedBy.get(fiber), "otherApplication"));
    runs.driven.get(id)?.owner.toPerson();
    refresh(runs.options, id);
  }
  await Promise.all([...working.values()].map((fiber) => runs.ends.stopForHandover(fiber)));
}

// A failed refresh of the old job must not block the next turn or a status change.
export function refresh(options: JobRunOptions, application: number) {
  try {
    options.changed(application);
  } catch (error) {
    options.cleanupFailed(error);
  }
}

/** What a turn that starts has made so far, which a start that fails takes down. */
export interface Made {
  cwd?: string;
  fiber?: Fiber.Fiber<string, unknown>;
  tools?: ToolServer;
  owner?: Driven;
  helpers?: ManagedHelperRunner;
  /** Set once the turn's tools open the tab, as a fill's and a first turn's do. */
  onTab?: true;
}

/** What a stop of a turn, by the person or by its tools, works with. */
type Stops = Pick<Runs, "working" | "stoppedBy" | "ends" | "driven">;

export async function takeControl(runs: Runs, fill?: typeof FillTurnSchema.Type): Promise<void> {
  const turns = [...runs.driven].filter(([id, { owner, turnId }]) => {
    if (owner.isPersons()) return false;
    if (fill === undefined) return true;
    return id === Number(fill.application) && turnId === fill.turnId;
  });
  await Promise.all(turns.map(([id, driven]) => tookControl(runs, id, driven)));
}

/**
 * The person took the tab the turn of `application` drives, by a click or key in it, by the
 * browser bar or by Take control, so the turn ends. A turn that handed the tab over ends by itself.
 */
export async function tookControl(
  runs: Stops &
    Pick<Runs, "control"> & { readonly options: Pick<JobRunOptions, "workspace" | "changed"> },
  application: number,
  driven: Driven,
): Promise<void> {
  // Before the turn has ended, the tab is already the person's: a form they send opens.
  driven.owner.toPerson();
  if (runs.driven.get(application) !== driven) return;
  driven.stopped = "tookControl";
  runs.control.set(application, { owner: "person" });
  // The turn that drives the tab now is the one to stop, not one that starts while this waits.
  const fiber = runs.working.get(application);
  if (driven.run === "waiting") driven.owner.stop();
  const notify = () => runs.options.changed(application);
  const { run } = driven;
  if (run === "continuing") return cleanup([() => driven.pause?.(), notify]);
  if (fiber === undefined || typeof run !== "number") return notify();
  // Only a confirmed handoff lets the harness finish on its own.
  let handed = false;
  await cleanup([
    notify,
    async () => {
      handed = await runs.options.workspace(handedOver(run));
    },
    async () => {
      if (handed || runs.working.get(application) !== fiber) return;
      runs.stoppedBy.set(fiber, stoppedFor(runs.stoppedBy.get(fiber), "tookControl"));
      await runs.ends.stop(fiber);
    },
  ]);
}

/**
 * The turn of `application`, which `ended` tells is over, read or opened a page off the public
 * web, so its tools end it (Question 77). A turn over or stopped another way already is left so,
 * and so is one whose tab is the person's, which ends as they took it or the agent handed it over.
 * Gives whether the turn is over, so the agent of one left to go on hears the tab is the person's.
 * The turn awaits the stop in cleanup because this call runs on the server it closes.
 */
export function offTheWeb(runs: Stops, application: number, ended: AbortSignal): boolean {
  const fiber = runs.working.get(application);
  if (fiber === undefined || ended.aborted || runs.stoppedBy.has(fiber)) return true;
  if (runs.driven.get(application)?.owner.isPersons() === true) return false;
  runs.stoppedBy.set(fiber, "notPublic");
  runs.ends.requestStop(fiber);
  return true;
}

// Fill buttons need an identity before a fiber exists. Other turns use their positive fiber IDs.
let nextFill = 0;

function watchFill(runs: Runs, application: number): Driven {
  const owner = agentDrives(runs.options.tab(), () => {
    void tookControl(runs, application, driven).catch(runs.options.takeFailed);
  });
  nextFill -= 1;
  const driven: Driven = { turnId: nextFill, owner, run: "waiting" };
  runs.driven.set(application, driven);
  try {
    runs.options.changed(application);
  } catch (error) {
    stopDriving(runs, application, driven);
    throw error;
  }
  return driven;
}

/** The application whose line shows a form held now on `tabId`, given the last primary-tab user. */
export function heldFor(
  runs: Pick<Runs, "driven" | "working">,
  lastUser: number | undefined,
  tabId?: number,
): number | undefined {
  if (tabId !== undefined && tabOwners.isChild(tabId)) {
    const owner = tabOwners.ownerOf(tabId);
    if (owner === undefined) return undefined;
    return !runs.working.has(owner) || typeof runs.driven.get(owner)?.run === "number"
      ? owner
      : undefined;
  }
  for (const [application, driven] of runs.driven) {
    if (typeof driven.run === "number") return application;
  }
  return runs.working.size === 0 ? lastUser : undefined;
}

/** Gives the person the tab `application`'s turn drives (or all when omitted), and tells the page. */
export function givePersonTab(runs: Runs, application?: number): void {
  if (application !== undefined && !runs.driven.has(application)) formHeld(runs, application);
  for (const [id, driven] of runs.driven) {
    if (application !== undefined && application !== id) continue;
    if (typeof driven.run !== "number" && driven.run !== "continuing") continue;
    formHeld(runs, id);
    driven.owner.toPerson();
    runs.options.changed(id);
  }
}

/** Whether no turn is at work, or the tab a turn drives is the person's, as its owner says. */
export function personDrives(runs: Activity): boolean {
  const activity = browserActivityOf(runs);
  return activity === "person" || activity === "idle";
}

export function cancelWaiting(runs: Runs, application: number, notify = runs.options.changed) {
  const driven = runs.driven.get(application);
  if (!driven || driven.run === "starting" || typeof driven.run === "number") return;
  stopDriving(runs, application, driven);
  notify(application);
}

export async function watchHandBack(
  runs: Runs,
  application: number,
  ready: Parameters<JobRuns["handBack"]>[1],
  unlessAtWork: (current: () => boolean, driven: Driven) => NextTurns,
) {
  if (runs.driven.get(application)?.stopped) cancelWaiting(runs, application);
  if (
    runs.working.has(application) ||
    runs.driven.has(application) ||
    [...runs.driven.values()].some((other) => !other.owner.isPersons())
  )
    return;
  const driven = watchFill(runs, application);
  const release = () => {
    if (runs.driven.get(application) !== driven) return;
    stopDriving(runs, application, driven);
    runs.options.changed(application);
  };
  let queuedFill = false;
  try {
    const request = await ready();
    if (!request || driven.stopped) return;
    const current = () => runs.driven.get(application) === driven && request.current();
    if (!current()) return;
    queuedFill = true;
    void goOn(unlessAtWork(current, driven), application, request.link).finally(release);
  } finally {
    if (!queuedFill) release();
  }
}

/** The turn's own tools, or every tool of the run, on the application's tab. */
async function toolsOf(runs: Runs, scope: TurnRun, made: Made): Promise<ToolServer> {
  const { options } = runs;
  const { application, run } = scope;
  // A turn that drives the tab moves it only while the tab is still the agent's.
  const mayDrive = () => made.owner?.owner.agentMay();
  const openPages = async () => {
    made.onTab = true;
    const offWeb = () => offTheWeb(runs, application, scope.ended);
    return browserRun(options, await runs.readerFor(application), scope, { mayDrive, offWeb });
  };
  const startHelpers = () => {
    const runner = createHelperRunner({
      workspace: options.workspace,
      folder: options.folder,
      runs: options.runs,
      // A helper sends the application's text through the account its turn runs with.
      harnessId: harnessOf(scope.agent),
      harness: (confirmed) => options.harness(confirmed, false, setupOf(scope.agent)),
      providers:
        scope.agent.piModel || scope.agent.openCode
          ? undefined
          : providerStore(scope.agent.providerFile),
      application,
      parentRun: run,
      ended: scope.ended,
      onChanged: () => options.changed(application),
    });
    made.helpers = runner;
    return runner;
  };
  const drive = () => {
    const driven = (made.owner ??= watchFill(runs, application));
    driven.run = run;
    return fillOwner(runs, application, driven, run);
  };
  const reach = oneReach({ browser: openPages, drive, helpers: startHelpers, page: options.tab });
  if (scope.tools === undefined) {
    return startRunTools({ folder: options.folder, application, run }, await reach.browser(), () =>
      options.changed(application),
    );
  }
  return scope.tools({ run, ...reach });
}

/** A press can reach the tab while its tools or provider settings are still loading. */
export async function launchTurn(
  runs: Runs,
  scope: (TurnRun | SearchRun) & Partial<Confirmed>,
  made: Made,
  setup: { readonly over: AbortController; readonly useOwnSetup: boolean },
) {
  const { agent, application } = scope;
  const { options } = runs;
  const interrupted = async (reason: StoppedBy) => {
    // The posting watch can settle a closed job before there's a fiber for it to stop.
    const closed = await options.workspace(closedBeforeApplying(application));
    const fiber = Effect.runFork(Effect.interrupt);
    runs.ends.keep(fiber, { over: setup.over, tools: made.tools });
    runs.stoppedBy.set(fiber, closed ? "postingClosed" : reason);
    return fiber;
  };
  // Opening the browser would give this job the previous job's page.
  if (made.owner?.stopped) return interrupted(made.owner.stopped);
  const work = await turnWork(runs, scope, made);
  const confirmed =
    made.owner?.stopped !== undefined || harnessOf(agent) !== "codex"
      ? undefined
      : stopFor(agent, scope.unsaved ?? (await providerForTurn(agent.providerFile)));
  if (made.owner?.stopped) return interrupted(made.owner.stopped);
  // A turn with the tab's tools takes the tab once its provider check passes, so it drops every form
  // still held, as each keeps the tab loading and holds its reads (§4.4). One the check stops, or one
  // with no tool on the tab, keeps them.
  if (made.onTab && !(confirmed instanceof Error)) dropForms();
  const task =
    confirmed instanceof Error
      ? Effect.fail(confirmed)
      : work(options.harness(confirmed, setup.useOwnSetup, setupOf(agent)));
  const fiber = Effect.runFork(task);
  runs.ends.keep(fiber, { over: setup.over, tools: made.tools });
  runs.working.set(application, fiber);
  made.fiber = fiber;
  options.changed(application);
  return fiber;
}

/** A search turn at work: its scope and the folder made for it. */
export type SearchRun = SearchScope & Pick<TurnRun, "cwd" | "agent" | "run">;

/**
 * Starts what the turn of `scope` works with, and gives the work a harness runs for it: a search,
 * which has none of ApplyCalm's tools, or a turn with its tools, kept in `made`.
 */
async function turnWork(
  runs: Runs,
  scope: TurnRun | SearchRun,
  made: Made,
): Promise<(harness: Harness<unknown>) => Effect.Effect<string, unknown>> {
  const { cwd } = scope;
  if ("search" in scope) {
    const { said, found } = scope.search;
    return (harness) => harness.runSearch({ ...scope.turn, cwd, said, found });
  }
  const { turn } = scope;
  const told =
    typeof turn === "function" ? Effect.promise((signal) => turn(signal)) : Effect.succeed(turn);
  const { workspace, changed } = runs.options;
  made.tools = await toolsOf(runs, scope, made);
  const server = { ...made.tools, toolTimeoutSec: TOOL_TIMEOUT_SEC };
  // Each answer the agent gives shows in the feed as it comes (PROGRESS, Questions 21).
  const said = async (words: string) => {
    await workspace(addRunEvent(scope.run, { kind: "agent", text: words }));
    changed(scope.application);
  };
  return (harness) =>
    told.pipe(Effect.flatMap((words) => harness.runTurn({ ...words, cwd, server, said })));
}
