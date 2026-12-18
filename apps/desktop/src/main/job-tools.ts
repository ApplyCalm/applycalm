// What a turn of a job's run works with (ARCHITECTURE §4.3, §5): the runs' shared state, the tools
// of a turn on the application's tab, and the work its harness runs. A search turn has none of
// ApplyCalm's tools.
import { dropForms } from "@applycalm/browser-engine/held";
import { agentDrives, type TabOwner } from "@applycalm/browser-engine/owner";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { handedOver } from "@applycalm/core/fill";
import { closedBeforeApplying } from "@applycalm/core/postings";
import { addRunEvent } from "@applycalm/core/runs";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { startRunTools, type ToolServer } from "@applycalm/harness-bridge/tools/server";
import { Effect, type Fiber } from "effect";
import type { BrowserActivity, FillTurnSchema, JobActivity } from "../shared/job.ts";
import { providerStore } from "./codex-provider.ts";
import { browserRun, type TurnRun } from "./job-browser.ts";
import { createHelperRunner, type ManagedHelperRunner } from "./job-helpers.ts";
import { goOn, type NextTurns } from "./job-next.ts";
import type { JobRunOptions, JobRuns } from "./job-run.ts";
import type { SearchScope } from "./job-search.ts";
import { type StoppedBy, stoppedFor } from "./job-turn-end.ts";
import { type ProviderAsk, setupOf, harnessOf } from "./run-agent.ts";
import type { TurnEnds } from "./turn-ends.ts";
import { oneReach } from "./turn-reach.ts";

// How long the harness waits for one of ApplyCalm's tools. Reading a slow page takes the longest.
const TOOL_TIMEOUT_SEC = 120;

/** Hand back can give the agent the tab before the workspace has a run for it. */
export interface Driven {
  run?: number;
  readonly turnId: number;
  readonly owner: TabOwner;
  stopped?: "byPerson" | "tookControl";
}

/** What every turn of the runs shares. */
export interface Runs {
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
  /** The last turn taken by the person on each job. A held form alone cancels no requests. */
  readonly taken: Map<number, number>;
  readonly readerFor: (application: number) => Promise<PageReader>;
  /** Whether the app quits, and every turn asked for and not yet over, which a quit waits for. */
  readonly quitting: { now: boolean; readonly turns: Set<Promise<boolean>> };
}

/** The first tab stays open when the person switches applications. Only one turn runs at a time. */
export function browserActivityOf(runs: Pick<Runs, "working" | "driven">): BrowserActivity {
  // Hand back can arrive while a different job still has to finish stopping.
  for (const [application, driven] of runs.driven) {
    if (!driven.owner.isPersons() && !runs.working.has(application))
      return { application: String(application), turnId: driven.turnId };
  }
  for (const [application, turn] of runs.working) {
    // An ended turn stays in working while its result is saved. It no longer has the tab.
    if (turn.pollUnsafe() !== undefined) continue;
    const driven = runs.driven.get(application);
    if (!driven) return "reading";
    if (driven.owner.isPersons()) return "person";
    return { application: String(application), turnId: driven.turnId };
  }
  return runs.working.size === 0 && runs.driven.size === 0 ? "idle" : "person";
}

export function activityOf(runs: Runs, application: number): JobActivity {
  const driven = runs.driven.get(application);
  const turnId = driven?.turnId ?? runs.working.get(application)?.id;
  return {
    ...(turnId === undefined ? {} : { turnId }),
    working: turnId !== undefined,
    drives: driven !== undefined,
    personsTab: driven?.owner.isPersons() ?? false,
  };
}

/** Stops watching the tab for a turn that drove it, once the turn has ended. */
export function stopDriving(runs: Runs, application: number, driven: Driven | undefined): void {
  driven?.owner.stop();
  if (driven !== undefined && runs.driven.get(application) === driven)
    runs.driven.delete(application);
}

export async function stopPrevious(runs: Runs, next: number, handBack?: Driven): Promise<void> {
  const { working } = runs;
  // A queued Hand back may still be waiting for a document. It has no fiber to interrupt.
  for (const [application, driven] of runs.driven) {
    if (driven === handBack || working.has(application)) continue;
    stopDriving(runs, application, driven);
    runs.options.changed(application);
  }
  // One application is worked on at a time (PRD §2), so another's turn gives way, and says why.
  const others = [...working].filter(([application]) => application !== next);
  for (const [, fiber] of others)
    runs.stoppedBy.set(fiber, stoppedFor(runs.stoppedBy.get(fiber), "otherApplication"));
  await Promise.all([...working.values()].map((fiber) => runs.ends.stop(fiber)));
}

/** What a turn that starts has made so far, which a start that fails takes down. */
export interface Made {
  cwd?: string;
  tools?: ToolServer;
  owner?: Driven;
  helpers?: ManagedHelperRunner;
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
    Pick<Runs, "taken"> & { readonly options: Pick<JobRunOptions, "workspace" | "changed"> },
  application: number,
  driven: Driven,
): Promise<void> {
  // Before the turn has ended, the tab is already the person's: a form they send opens.
  driven.owner.toPerson();
  if (runs.driven.get(application) !== driven) return;
  driven.stopped = "tookControl";
  runs.taken.set(application, driven.turnId);
  runs.options.changed(application);
  // The turn that drives the tab now is the one to stop, not one that starts while this waits.
  const fiber = runs.working.get(application);
  if (fiber === undefined || driven.run === undefined) return;
  const stop = async () => {
    if (runs.working.get(application) !== fiber) return;
    runs.stoppedBy.set(fiber, stoppedFor(runs.stoppedBy.get(fiber), "tookControl"));
    await runs.ends.stop(fiber);
  };
  try {
    if (await runs.options.workspace(handedOver(driven.run))) return;
  } catch (lookupError) {
    // Only a confirmed handoff lets the harness finish on its own.
    await stop().catch((stopError: unknown) => {
      throw new AggregateError(
        [lookupError, stopError],
        "Take control failed to read the handoff and stop the turn",
      );
    });
    throw lookupError;
  }
  await stop();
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
    void tookControl(runs, application, driven);
  });
  nextFill -= 1;
  const driven: Driven = { turnId: nextFill, owner };
  runs.driven.set(application, driven);
  runs.options.changed(application);
  return driven;
}

/** Gives the person the tab `application`'s turn drives (or all when omitted), and tells the page. */
export function givePersonTab(runs: Runs, application?: number): void {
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
export const personDrives = (runs: Runs): boolean =>
  runs.driven.size === 0
    ? runs.working.size === 0
    : [...runs.driven.values()].every((driven) => driven.owner.isPersons());

export function stopStarting(runs: Runs, application: number): boolean {
  const driven = runs.driven.get(application);
  if (!driven || runs.working.has(application)) return false;
  driven.stopped = "byPerson";
  driven.owner.toPerson();
  runs.taken.set(application, driven.turnId);
  runs.options.changed(application);
  return true;
}

export async function watchHandBack(
  runs: Runs,
  application: number,
  ready: Parameters<JobRuns["handBack"]>[1],
  unlessAtWork: (current: () => boolean, driven: Driven) => NextTurns,
) {
  const watching =
    !runs.working.has(application) &&
    !runs.driven.has(application) &&
    [...runs.driven.values()].every((other) => other.owner.isPersons());
  const driven = watching ? watchFill(runs, application) : undefined;
  const release = () => {
    if (!driven || runs.driven.get(application) !== driven) return;
    stopDriving(runs, application, driven);
    runs.options.changed(application);
  };
  let queuedFill = false;
  try {
    const request = await ready;
    if (!driven || !request) return;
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
  // A turn that uses the tab drops every form still held, as each keeps the tab loading and holds
  // its reads (§4.4).
  const openPages = async () => {
    dropForms();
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
    const driven = made.owner ?? watchFill(runs, application);
    driven.run = run;
    made.owner = driven;
    return driven.owner;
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
  scope: TurnRun | SearchRun,
  made: Made,
  setup: { readonly over: AbortController; readonly useOwnSetup: boolean },
) {
  const { agent, application } = scope;
  const { options } = runs;
  const work = await turnWork(runs, scope, made);
  const confirmed =
    made.owner?.stopped !== undefined || harnessOf(agent) !== "codex"
      ? undefined
      : await providerStore(agent.providerFile).read();
  const turn = { over: setup.over, tools: made.tools };
  if (made.owner?.stopped !== undefined) {
    // The posting watch can settle a closed job before there's a fiber for it to stop.
    const closed = await options.workspace(closedBeforeApplying(application));
    const fiber = Effect.runFork(Effect.interrupt);
    runs.ends.keep(fiber, turn);
    runs.stoppedBy.set(fiber, closed ? "postingClosed" : made.owner.stopped);
    return fiber;
  }
  const harness = options.harness(confirmed, setup.useOwnSetup, setupOf(agent));
  const fiber = Effect.runFork(work(harness));
  runs.ends.keep(fiber, turn);
  runs.working.set(application, fiber);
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
  const tools = await toolsOf(runs, scope, made);
  made.tools = tools;
  const server = { ...tools, toolTimeoutSec: TOOL_TIMEOUT_SEC };
  // Each answer the agent gives shows in the feed as it comes (PROGRESS, Questions 21).
  const said = async (words: string) => {
    await workspace(addRunEvent(scope.run, { kind: "agent", text: words }));
    changed(scope.application);
  };
  return (harness) =>
    told.pipe(Effect.flatMap((words) => harness.runTurn({ ...words, cwd, server, said })));
}
