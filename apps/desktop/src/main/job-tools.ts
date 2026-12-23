// What a turn of a job's run works with (ARCHITECTURE §4.3, §5): the runs' shared state, the tools
// of a turn on the application's tab, and the work its harness runs. A search turn has none of
// ApplyCalm's tools.
import { agentDrives, personsFromStart, type TabOwner } from "@applycalm/browser-engine/owner";
import { handedOver } from "@applycalm/core/fill";
import { closedBeforeApplying } from "@applycalm/core/postings";
import { tabWithPerson } from "@applycalm/core/resume";
import { addRunEvent } from "@applycalm/core/runs";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { startRunTools, type ToolServer } from "@applycalm/harness-bridge/tools/server";
import { Effect, type Fiber } from "effect";
import type { BrowserActivity, FillTurnSchema, JobActivity } from "../shared/job.ts";
import { providerStore } from "./codex-provider.ts";
import { browserRun, sentToLink, stoppedBySend, type TurnRun } from "./job-browser.ts";
import { browserCalls, toolCalls } from "./job-calls.ts";
import { goingTurns } from "./job-going.ts";
import { createHelperRunner, type ManagedHelperRunner } from "./job-helpers.ts";
import type { ReaderManager } from "./job-readers.ts";
import type { Confirmed } from "./job-next.ts";
import type { JobRunOptions } from "./job-run.ts";
import { type TurnSteers, withSteers } from "./job-steer.ts";
import type { SearchScope } from "./job-search.ts";
import { type StoppedBy, stoppedFor } from "./job-turn-end.ts";
import { confirmedFor, setupOf, harnessOf, stopFor } from "./run-agent.ts";
import type { ProviderQuestion } from "./provider-answer.ts";
import { agentTakes, harnessExits } from "./tab-driver.ts";
import { cleanup, type Quitting, type TurnEnds, turnEnds } from "./turn-ends.ts";
import { oneReach } from "./turn-reach.ts";
import { barMoved, type FillControl, fillOwner, formHeld, keepPersonsTab } from "./fill-control.ts";

// How long the harness waits for one of ApplyCalm's tools. Reading a slow page takes the longest.
const TOOL_TIMEOUT_SEC = 120;

/** Hand back can give the agent the tab before the workspace has a run for it. */
export interface Driven {
  run: "waiting" | "starting" | "saving" | "continuing" | number;
  readonly turnId: number;
  readonly owner: TabOwner;
  stopped?: "byPerson" | "tookControl";
  pause?: () => Promise<void>;
  /** Set once a form on its application's line is held on the first tab, before the tab is lent. */
  heldOnTab?: true;
}

/** What every turn of the runs shares. */
export interface Runs {
  readonly options: JobRunOptions;
  /** The fiber of each application's turn at work. */
  readonly working: Map<number, Fiber.Fiber<string, unknown>>;
  /** A tab can post after its turn ends, so keep the last run for each application. */
  readonly latestRun: Map<number, { run: number; over: AbortSignal }>;
  /** A retry must wait until the previous tailoring proposal reaches the workspace. */
  readonly tailoring: Set<number>;
  /** The question about its provider each application's last turn ended with. */
  readonly asked: Map<number, ProviderQuestion>;
  /** How the person stopped each turn they stopped. Any other turn stopped was for a newer one. */
  readonly stoppedBy: WeakMap<Fiber.Fiber<string, unknown>, StoppedBy>;
  /** Each turn's end for its tools, which every stop of a turn goes through. */
  readonly ends: TurnEnds;
  /** A fill watches for input before its run owns the page and its forms. */
  readonly driven: Map<number, Driven>;
  /** Each transfer invalidates requests queued before it, even after the person hands back. */
  readonly control: Map<number, FillControl>;
  /** How many times the person pressed Send it on each application's forms (Next 335). */
  readonly sent: Map<number, number>;
  /** The turn at work of each application that takes the person's words (job-steer.ts). */
  readonly steers: Map<number, TurnSteers>;
  readonly readers: ReaderManager;
  readonly quitting: Quitting;
  /** The requests for a due turn that are not over yet, whoever asked for it. */
  readonly going: ReturnType<typeof goingTurns>;
}

export function sharedRuns(options: JobRunOptions, readers: ReaderManager): Runs {
  return {
    options,
    working: new Map(),
    latestRun: new Map(),
    tailoring: new Set(),
    asked: new Map(),
    stoppedBy: new WeakMap(),
    ends: turnEnds(),
    driven: new Map(),
    control: new Map(),
    sent: new Map(),
    steers: new Map(),
    readers,
    quitting: {
      now: false,
      turns: options.underWay ?? new Set(),
      ofJob: new Map(),
      deleted: new Set(),
    },
    going: goingTurns((application) => refresh(options, application)),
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
  /** Set once the turn's harness hands its agent the task. */
  heard?: true;
  /** Set as `heard`, unless the tab is the person's by then. */
  took?: true;
}

/** What a stop of a turn, by the person or by its tools, works with. */
type Stops = Pick<Runs, "working" | "stoppedBy" | "ends" | "driven">;

export async function takeControl(runs: Runs, fill?: typeof FillTurnSchema.Type): Promise<void> {
  // Counted though no turn drives the tab yet, so a fill about to start takes no tab after it.
  if (fill === undefined) barMoved(runs);
  const turns = [...runs.driven].filter(([id, driven]) => {
    const { owner, turnId } = driven;
    if (fill && (id !== Number(fill.application) || turnId !== fill.turnId)) return false;
    // A stopped turn is over, so a move from the bar, as Reload after a crash, only takes its tab:
    // an answer to its question still goes on with the form.
    const over = fill === undefined && harnessExits(runs, id);
    if (!owner.isPersons() && !over) return true;
    // Theirs since a form was held: the turn goes on, and what its agent began in the tab stops.
    owner.toPerson();
    if (over) refresh(runs.options, id);
    return false;
  });
  await Promise.all(turns.map(([id, driven]) => tookControl(runs, id, driven)));
}

/**
 * The person took the tab the turn of `application` drives, by a click or key in it, by the
 * browser bar or by Take control, so the turn ends. A turn that handed the tab over ends by itself.
 */
export async function tookControl(
  runs: Stops &
    Pick<Runs, "control" | "quitting"> & {
      readonly options: Pick<JobRunOptions, "workspace" | "changed" | "takeFailed">;
    },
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
  const ends = fiber !== undefined && typeof run === "number";
  // No fiber ends as taken before the harness starts or as the turn's end is saved, so the run says so.
  if (!ends) keepPersonsTab(runs, application);
  if (run === "continuing") return cleanup([() => driven.pause?.(), notify]);
  if (!ends) return notify();
  // Only a confirmed handoff lets the harness finish on its own.
  let handed = false;
  await cleanup([
    notify,
    async () => {
      const kept = Effect.andThen(tabWithPerson(application), handedOver(run));
      handed = await runs.options.workspace(kept);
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
export const offTheWeb = (runs: Stops, application: number, ended: AbortSignal): boolean =>
  endedByTools(runs, application, ended, "notPublic");

/** Ends the turn of `application` for the reason `by`, as `offTheWeb` says. */
export function endedByTools(
  runs: Stops,
  application: number,
  ended: AbortSignal,
  by: "notPublic" | "tabCrashed",
): boolean {
  const fiber = runs.working.get(application);
  if (fiber === undefined || ended.aborted || runs.stoppedBy.has(fiber)) return true;
  if (runs.driven.get(application)?.owner.isPersons() === true) return false;
  runs.stoppedBy.set(fiber, by);
  runs.ends.requestStop(fiber);
  return true;
}

// Fill buttons need an identity before a fiber exists. Other turns use their positive fiber IDs.
let nextFill = 0;

/** A fill the person cancelled before it took the tab, so it watches nothing of who drives it. */
export function cancelledFill(runs: Runs, application: number): Driven {
  const driven: Driven = { turnId: (nextFill -= 1), owner: personsFromStart(), run: "starting" };
  runs.driven.set(application, driven);
  return driven;
}

export function watchFill(runs: Runs, application: number, turnId = (nextFill -= 1)): Driven {
  const owner = agentDrives(runs.options.tab(), () => {
    void tookControl(runs, application, driven).catch(runs.options.takeFailed);
  });
  const driven: Driven = { turnId, owner, run: "waiting" };
  runs.driven.set(application, driven);
  try {
    runs.options.changed(application);
  } catch (error) {
    stopDriving(runs, application, driven);
    throw error;
  }
  return driven;
}

/**
 * Gives the person the tab `application`'s turn drives (or all when omitted), and tells the page.
 * A form held on its line on the first tab keeps that tab its own after its turn, as the reply
 * page its Send it opens is (§4.4).
 */
export function givePersonTab(runs: Runs, application?: number, tabId?: number): void {
  const onFirstTab = tabId !== undefined && tabId === runs.options.tab().id;
  if (application !== undefined && onFirstTab) keepTab(runs, application);
  if (application !== undefined && !runs.driven.has(application)) formHeld(runs, application);
  for (const [id, driven] of runs.driven) {
    if (application !== undefined && application !== id) continue;
    if (typeof driven.run !== "number" && driven.run !== "continuing") continue;
    toPersonOf(runs, id, driven, "held");
  }
}

/** Gives the person the tab `driven`, the turn of `application`, drives, and tells the page. */
function toPersonOf(runs: Runs, application: number, driven: Driven, form?: "held"): void {
  formHeld(runs, application);
  driven.owner.toPerson(form);
  keepPersonsTab(runs, application);
  runs.options.changed(application);
}

/** Keeps the first tab with `application` after its turn, whether lent to it yet or not. */
function keepTab(runs: Runs, application: number): void {
  runs.readers.keep(application);
  const driven = runs.driven.get(application);
  if (driven !== undefined) driven.heldOnTab = true;
}

/**
 * Gives the person the tab of `application`'s fill while it is the agent's, as their Send it acts
 * on it: a fill at work or between two turns goes on with the tab theirs, and one waiting or
 * starting starts no harness. A turn saving its end has closed its tools.
 */
export function sentByPerson(runs: Runs, application: number): void {
  // Counted first, so a turn asked before the press takes no tab once it starts (Next 335).
  runs.sent.set(application, (runs.sent.get(application) ?? 0) + 1);
  keepPersonsTab(runs, application);
  const driven = runs.driven.get(application);
  if (driven === undefined || driven.run === "saving") return;
  // Theirs since the form was held, so what the agent still does in the tab stops.
  if (driven.owner.isPersons()) return driven.owner.toPerson();
  // A fill whose harness hasn't started ends as Take control ends it, before it has the task.
  const unstarted = typeof driven.run === "number" && !runs.working.has(application);
  if (driven.run === "starting" || unstarted) {
    void tookControl(runs, application, driven).catch(runs.options.takeFailed);
    return;
  }
  // A Hand back still waiting starts no fill then, so the person hands back again.
  if (driven.run === "waiting") stopDriving(runs, application, driven);
  toPersonOf(runs, application, driven);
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

/**
 * Gives the person the tab of the job link's turn of `scope`, whose agent asked them to sign in or
 * to answer the page. The turn drove no tab until now, so it keeps the id its Stop names.
 */
function firstHandedOver(runs: Runs, { application, run }: TurnRun, made: Made): void {
  const driven = (made.owner ??= watchFill(runs, application, made.fiber?.id));
  driven.run = run;
  driven.owner.toPerson();
  keepPersonsTab(runs, application);
  runs.options.changed(application);
}

/** The host of `address`, or undefined for a page that has none, as an empty tab. */
const hostOf = (address: string) =>
  (URL.canParse(address) ? new URL(address).host : "") || undefined;

/** The turn's own tools, or every tool of the run, on the application's tab. */
async function toolsOf(
  runs: Runs,
  scope: TurnRun & Partial<Confirmed>,
  made: Made,
): Promise<ToolServer> {
  const { options } = runs;
  const { application, run } = scope;
  // A turn that drives the tab moves it only while the tab is still the agent's.
  const owner = () => made.owner?.owner;
  const openPages = async () => {
    made.onTab = true;
    const offWeb = () => offTheWeb(runs, application, scope.ended);
    const crashed = () => endedByTools(runs, application, scope.ended, "tabCrashed");
    // A fill's own tools ask who drives before each step. A first turn has only these.
    const handed = () => scope.tools === undefined && made.owner?.owner.isPersons() === true;
    const theirs = () => stoppedBySend(runs, scope, made.fiber) || handed();
    const reader = await runs.readers.readerFor(application);
    return browserRun(options, reader, scope, { owner, offWeb, crashed, theirs });
  };
  // A yes for this run alone is in no file, and its helpers are part of the run.
  const readProvider = async () =>
    scope.once ?? (await providerStore(scope.agent.providerFile).read());
  const startHelpers = () => {
    const runner = createHelperRunner({
      workspace: options.workspace,
      folder: options.folder,
      runs: options.runs,
      // A helper sends the application's text through the account its turn runs with.
      harnessId: harnessOf(scope.agent),
      harness: (confirmed) => options.harness(confirmed, false, setupOf(scope.agent)),
      providers: harnessOf(scope.agent) === "codex" ? { read: readProvider } : undefined,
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
    const browsing = browserCalls(options, scope, await reach.browser());
    return startRunTools({ folder: options.folder, application, run }, browsing, {
      answered: () => options.changed(application),
      handedOver: () => firstHandedOver(runs, scope, made),
      site: () => hostOf(options.tab().getURL()),
    });
  }
  return scope.tools({ run, ...reach });
}

/**
 * A turn whose harness never hands its agent the task leaves the tab to the application that had
 * it, so a form, a download or a new tab there is that application's again (§4.4). A form on the
 * turn's own line on that tab, held now or held while it was lent, keeps the tab. Its start is
 * over either way, so a form in a tab another application's page opened may go.
 */
function leaveTab(runs: Runs, application: number, made: Made): void {
  runs.readers.startEnded(application, false);
  if (!made.onTab || made.took === true || made.owner?.heldOnTab === true) return;
  const { heldForms, tab } = runs.options;
  if (heldForms(application, tab().id).size === 0) runs.readers.giveBack(application);
}

type TurnScope = (TurnRun | SearchRun) & Partial<Confirmed>;
type TurnSetup = { readonly over: AbortController; readonly useOwnSetup: boolean };

export async function launchTurn(runs: Runs, scope: TurnScope, made: Made, setup: TurnSetup) {
  try {
    return await startTurn(runs, scope, made, setup);
  } catch (error) {
    leaveTab(runs, scope.application, made);
    throw error;
  }
}

/** A press can reach the tab while its tools or provider settings are still loading. */
async function startTurn(runs: Runs, scope: TurnScope, made: Made, setup: TurnSetup) {
  const { agent, application } = scope;
  const { options } = runs;
  const interrupted = async (reason: StoppedBy) => {
    leaveTab(runs, application, made);
    // The posting watch can settle a closed job before there's a fiber for it to stop.
    const closed = await options.workspace(closedBeforeApplying(application));
    const fiber = Effect.runFork(Effect.interrupt);
    runs.ends.keep(fiber, { over: setup.over, tools: made.tools });
    runs.stoppedBy.set(fiber, closed ? "postingClosed" : reason);
    return fiber;
  };
  const started = (task: Effect.Effect<string, unknown>) => {
    const fiber = Effect.runFork(
      task.pipe(Effect.ensuring(Effect.sync(() => leaveTab(runs, application, made)))),
    );
    runs.ends.keep(fiber, { over: setup.over, tools: made.tools });
    runs.working.set(application, fiber);
    made.fiber = fiber;
    options.changed(application);
    return fiber;
  };
  // Opening the browser would give this job the previous job's page.
  if (made.owner?.stopped) return interrupted(made.owner.stopped);
  // A Send it since a job link's turn was asked gave the person the tab, so no harness starts.
  if (sentToLink(scope)) return interrupted("sentForm");
  const codex = harnessOf(agent) === "codex";
  // A provider save or read that failed before the handover stops the turn before any tools start,
  // so held forms stay.
  if (codex && scope.unsaved) return started(Effect.fail(stopFor(agent, scope.unsaved)));
  const work = await turnWork(runs, scope, made);
  // Read once the tools are up, so a confirmation that went with a removed account confirms nothing.
  const confirmed =
    made.owner?.stopped !== undefined || !codex ? undefined : await confirmedFor(agent, scope.once);
  if (made.owner?.stopped) return interrupted(made.owner.stopped);
  if (sentToLink(scope)) return interrupted("sentForm");
  // A turn with the tab's tools takes the tab once its harness hands the agent the task, so it drops
  // every form still held, as each keeps the tab loading and holds its reads (§4.4). One the check
  // stops, one whose harness fails before that, or one with no tool on the tab, keeps them, and so
  // does one whose tab is the person's by then, as its agent never has the tab. Either way its
  // start is over, so a form in a tab another application's page opened may go.
  const takeTab = () => {
    made.heard = true;
    // A Send it as a job link's harness started stops the turn, and its form stays for the press.
    const keeps = made.owner?.owner.isPersons() === true || stoppedBySend(runs, scope, made.fiber);
    if (!keeps) made.took = true;
    if (!keeps && made.onTab) agentTakes(runs, application);
    // A first turn has no owner of its own, so an older Stop or click would hold back the fill.
    const persons = runs.control.get(application)?.owner === "person";
    if (!keeps && made.onTab && !made.owner && persons)
      runs.control.set(application, { owner: "agent" });
    runs.readers.startEnded(application, made.onTab === true && !keeps);
  };
  return started(
    confirmed instanceof Error
      ? Effect.fail(confirmed)
      : work(options.harness(confirmed, setup.useOwnSetup, setupOf(agent)), takeTab),
  );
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
): Promise<(harness: Harness<unknown>, started: () => void) => Effect.Effect<string, unknown>> {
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
  made.tools.onCall(toolCalls(runs.options, scope));
  const server = { ...made.tools, toolTimeoutSec: TOOL_TIMEOUT_SEC };
  // Each answer the agent gives shows in the feed as it comes (PROGRESS, Questions 21).
  const said = async (words: string) => {
    await workspace(addRunEvent(scope.run, { kind: "agent", text: words }));
    changed(scope.application);
  };
  return (harness, started) =>
    told.pipe(
      Effect.flatMap((words) =>
        withSteers(runs, scope, (takesWords) =>
          harness.runTurn({ ...words, cwd, server, said, started, takesWords }),
        ),
      ),
    );
}
