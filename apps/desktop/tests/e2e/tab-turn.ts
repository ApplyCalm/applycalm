// The hidden Electron host lets us inspect the workspace when Quit returns, before the process
// exits. Its real tab also lets a refused read or move coincide with Take control (Question 77).
import assert from "node:assert/strict";
import { readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { agentDrives } from "@applycalm/browser-engine/owner";
import { addApplication, statusOf } from "@applycalm/core/applications";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { runsOf, startRun } from "@applycalm/core/runs";
import { handOff } from "@applycalm/core/fill";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { Cause, Effect, Exit, Fiber } from "effect";
import { SqlClient, SqlError } from "effect/sql";
import { BrowserWindow, type WebContents } from "electron";
import { browserActivityOf } from "../../src/main/browser-activity.ts";
import { described } from "../../src/main/error-log.ts";
import { heldFor, personDrives } from "../../src/main/held-tabs.ts";
import { settleClosed } from "../../src/main/job-cleanup.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { moved } from "../../src/main/job-request-order.ts";
import { type JobRunOptions, jobRuns } from "../../src/main/job-run.ts";
import type { FillControl } from "../../src/main/fill-control.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { takeAtStart } from "./tab-startup.ts";
import { wentBackDuringRead } from "./tab-went-back.ts";
import { stopWhileEnding } from "./tab-answer.ts";
import { activityOf, type Driven, stopDriving, tookControl } from "../../src/main/job-tools.ts";
import { offTheWeb } from "../../src/main/tools-end.ts";
import type { StoppedBy } from "../../src/main/job-turn-end.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { turnEnds } from "../../src/main/turn-ends.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { heldOn, heldOnTab, lineOf, newJob } from "./tab-held-close.ts";
import { agentHasTab } from "./tab-agent-has.ts";
import { childWaits } from "./tab-child-waits.ts";
import { lentTab } from "./tab-lent.ts";
import { leftWork } from "./tab-left.ts";
import { failedTabNotice } from "./tab-told.ts";
import { sentDuringFill } from "./tab-read-after.ts";
import { handedBackInLine } from "./tab-line.ts";
import { sentAfterAsking } from "./tab-sent-asked.ts";
import { firstTurnHandsOver } from "./tab-first-handoff.ts";
import { failingServer } from "../failing-server.ts";
import { ownCodexOnly } from "../storage/targets.ts";

type Turn = Fiber.Fiber<string, unknown>;

const none = () => ({ turns: new Set<Promise<unknown>>(), ofJob: new Map() });

/** Another application starts while the refused turn is still stopping. */
async function closedWhileStopping() {
  const starting = oneAtATime();
  const fiber = Effect.runFork(Effect.never);
  const runs = {
    working: new Map<number, Turn>([[4, fiber]]),
    stoppedBy: new WeakMap<Turn, StoppedBy>(),
    ends: turnEnds(),
    driven: new Map<number, Driven>(),
    options: { heldForms: () => new Set<string>() },
    readers: readerManager(() => undefined),
  };
  const over = new AbortController();
  runs.ends.keep(fiber, { over });
  offTheWeb(runs, 4, over.signal);
  const release = Promise.withResolvers<void>();
  const next = starting.inTurn(() => release.promise);
  const closing = settleClosed(runs, starting, 4);
  await runs.ends.stop(fiber);
  const reason = runs.stoppedBy.get(fiber);
  runs.working.delete(4);
  release.resolve();
  await Promise.all([next, closing]);
  assert.equal(reason, "postingClosed");
}

async function closedDuringHandBack(page: WebContents, folder: string, archive: boolean) {
  const workspace = openWorkspace(folder);
  const { application, held } = await lineOf(workspace);
  let closing = false;
  const failure = new Error("Cannot notify the page");
  const unexpected = () => assert.fail(`A waiting Hand back for ${application} starts no turn`);
  const failures: unknown[] = [];
  const changed = () => {
    if (closing) throw failure;
  };
  const jobs = jobRuns({
    workspace,
    folder,
    runs: folder,
    tab: () => page,
    playbooks: [],
    heldForms: held.formsOf,
    appLanguage: () => "en",
    targets: ownCodexOnly,
    agentOf: unexpected,
    harness: unexpected,
    takeFailed: unexpected,
    cleanupFailed: (error) => failures.push(error),
    changed,
  });
  const ready = Promise.withResolvers<undefined>();
  const waiting = jobs.handBack(application, () => ready.promise);
  const check = heldOn(page, application, held.watch);
  try {
    if (!archive) await workspace(keepPostingAnswer(application, "closed"));
    closing = true;
    if (archive) {
      const errors: unknown[] = [];
      const services = {
        runs: jobs,
        workspace,
        settings: () => ({ language: "en", appearance: "system" }) as const,
        changed,
        actionFailed: (error: unknown) => errors.push(error),
      };
      const kept = await moved(services, new Map(), {
        application: String(application),
        status: "archived",
        fromRow: true,
      });
      assert.equal(kept, true);
      assert.equal(await workspace(statusOf(application)), "archived");
      assert.deepEqual(failures, [failure]);
      assert.deepEqual(errors, [failure]);
    } else {
      await assert.rejects(async () => jobs.settle(application), failure);
      assert.deepEqual(failures, []);
    }
    check();
    assert.equal(jobs.browserActivity(), "idle");
  } finally {
    ready.resolve(undefined);
    await waiting;
  }
}

async function quitAfterFailedStop(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const link = "https://orchard-lane.example/jobs/1";
  const application = await workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: link,
      status: "in_progress",
    }),
  );
  const running = Promise.withResolvers<void>();
  const jobs = jobRuns({
    takeFailed: (error) => {
      throw error;
    },
    cleanupFailed: (error) => {
      throw error;
    },
    workspace,
    folder,
    runs: folder,
    harness: () => fakeHarness([], { waits: true, released: async () => running.resolve() }),
    targets: ownCodexOnly,
    agentOf: (pick) => runAgent(folder, { language: "en", appearance: "light" }, pick),
    tab: () => page,
    changed: (id) => assert.equal(id, application),
    playbooks: [],
    heldForms: () => new Set(),
    appLanguage: () => "en",
  });
  const turn = jobs.turnThenFit({
    application,
    link,
    turn: jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" }),
    tools: failingServer,
  });
  await Promise.race([running.promise, turn]);
  assert.ok(jobs.working(application));
  // Electron can exit as soon as quit settles, before the caller of turnThenFit resumes.
  const atQuit = async () => {
    await assert.rejects(jobs.quit(), /Failed to close tools/);
    return readdirSync(folder).filter((name) => name.startsWith("job-"));
  };
  const [remaining] = await Promise.all([atQuit(), assert.rejects(turn, /Failed to close tools/)]);
  assert.deepEqual(remaining, []);
  const run = (await workspace(runsOf(application))).at(-1);
  assert.equal(run?.state, "failed");
  // The app quit on the turn, whose agent had the tab, so the next start goes on with it.
  assert.deepEqual(run?.events.at(-1), {
    kind: "ended",
    reason: "stopped",
    cutOff: "agent",
    at: run.endedAt,
  });
}

function bothFailures(error: unknown): boolean {
  assert.ok(error instanceof AggregateError);
  assert.ok(SqlError.isSqlError(error.errors[0]));
  assert.ok(error.errors[1] instanceof Error);
  assert.match(error.errors[1].message, /Failed to close tools/);
  const entry = described(error);
  assert.equal(entry.match(/Failed to close tools/g)?.length, 1);
  assert.match(entry, /no such table: agent_runs/);
  return true;
}

async function failedLookup(page: WebContents, folder: string) {
  const workspace = openWorkspace(join(folder, "unreadable"));
  await workspace(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`ALTER TABLE agent_runs RENAME TO unavailable_runs`;
    }),
  );
  for (const situation of ["replaced", "close failed", "current"]) {
    const replaced = situation === "replaced";
    const turn = Effect.runFork(Effect.never);
    const over = new AbortController();
    const driven = { run: 1, turnId: turn.id, owner: agentDrives(page, () => undefined) };
    const runs = {
      options: {
        workspace,
        changed: (id: number) => assert.equal(id, 1),
        takeFailed: (error: unknown) => assert.ifError(error),
      },
      quitting: { now: false, deleted: new Set<number>(), ...none() },
      working: new Map<number, Turn>([[1, turn]]),
      stoppedBy: new WeakMap<Turn, StoppedBy>(),
      ends: turnEnds(),
      driven: new Map([[1, driven]]),
      control: new Map<number, FillControl>(),
    };
    const tools = situation === "close failed" ? await failingServer() : undefined;
    runs.ends.keep(turn, { over, tools });
    const taking = tookControl(runs, 1, driven);
    const next = replaced ? Effect.runFork(Effect.never) : undefined;
    if (next) runs.working.set(1, next);
    try {
      await assert.rejects(taking, tools ? bothFailures : SqlError.isSqlError);
      assert.equal(driven.owner.isPersons(), true);
      assert.equal(over.signal.aborted, !replaced, "Take control must stop only the current fill");
      assert.equal(runs.stoppedBy.get(turn), replaced ? undefined : "tookControl");
      const exit = turn.pollUnsafe();
      if (next) {
        assert.equal(exit, undefined);
        assert.equal(next.pollUnsafe(), undefined);
      } else assert.ok(exit && Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause));
    } finally {
      driven.owner.stop();
      if (tools) await assert.rejects(runs.ends.stop(turn), /Failed to close tools/);
      else await runs.ends.stop(turn);
      if (next) await runs.ends.stop(next);
    }
  }
}

// Only production keeps the tabs of several applications.
const noTabsKept: Pick<JobRunOptions, "kept"> = {};

function turnsOnPage(folder: string, changes: number[]) {
  return {
    options: {
      workspace: openWorkspace(join(folder, "workspace")),
      changed: (application: number) => changes.push(application),
      takeFailed: (error: unknown) => assert.ifError(error),
      ...noTabsKept,
    },
    quitting: { now: false, deleted: new Set<number>(), ...none() },
    working: new Map<number, Turn>(),
    stoppedBy: new WeakMap<Turn, StoppedBy>(),
    ends: turnEnds(),
    driven: new Map<number, Driven>(),
    latestRun: new Map<number, { run: number; over: AbortSignal }>(),
    control: new Map<number, FillControl>(),
  };
}

async function failedTakeNotice(page: WebContents, folder: string, handed: boolean) {
  const runs = turnsOnPage(folder, []);
  const { workspace } = runs.options;
  const id = await workspace(newJob());
  const run = await workspace(startRun(id, "codex"));
  if (handed)
    await workspace(handOff(run, { reason: "ready_to_submit", message: "Ready to review" }));
  const turn = Effect.runFork(Effect.never);
  const over = new AbortController();
  const driven = { run, turnId: -1, owner: agentDrives(page, () => undefined) };
  runs.working.set(id, turn);
  runs.driven.set(id, driven);
  runs.ends.keep(turn, { over });
  const failed = new Error("Cannot refresh the fill");
  runs.options.changed = () => {
    throw failed;
  };
  try {
    const taking = tookControl(runs, id, driven);
    assert.equal(driven.owner.isPersons(), true);
    await assert.rejects(taking, failed);
    assert.equal(over.signal.aborted, !handed);
    assert.equal(runs.stoppedBy.get(turn), handed ? undefined : "tookControl");
  } finally {
    driven.owner.stop();
    await runs.ends.stop(turn);
  }
}

async function readingDuringSave(page: WebContents, folder: string) {
  const runs = turnsOnPage(folder, []);
  const reading = Effect.runFork(Effect.never);
  const owner = agentDrives(page, () => undefined);
  try {
    const finished = Effect.runFork(Effect.succeed("completed"));
    await Effect.runPromise(Fiber.await(finished));
    runs.working.set(1, finished);
    runs.driven.set(1, { turnId: -1, owner, run: 1 });
    assert.deepEqual(browserActivityOf(runs), { application: "1", turnId: -1 });
    runs.working.delete(1);
    runs.driven.set(1, { turnId: -1, owner, run: "waiting" });
    assert.equal(heldFor(runs, 2, page.id), 2, "the last reader keeps its own form");
    runs.working.set(2, reading);
    assert.equal(browserActivityOf(runs), "reading");
    assert.equal(heldFor(runs, 2, page.id), undefined);
    owner.toPerson();
    assert.equal(browserActivityOf(runs), "reading");
    assert.equal(personDrives(runs, page.id), false);
    runs.stoppedBy.set(reading, "otherApplication");
    assert.equal(
      browserActivityOf(runs),
      "person",
      "a stopped reader cannot take the toolbar back",
    );
  } finally {
    owner.stop();
    await runs.ends.stop(reading);
  }
}

/**
 * The cases of whose the host's tab is, and of held forms and Send it on it, each in a folder under
 * `folder`, where the agent may read the sites on this computer `local` holds.
 */
async function formsOnTab(page: WebContents, folder: string, local: readonly string[]) {
  await agentHasTab(page, join(folder, "agent-has"));
  await heldOnTab(page, folder);
  await wentBackDuringRead(local);
  const cases = { lent: lentTab, left: leftWork, child: childWaits, line: handedBackInLine };
  for (const [name, runCase] of Object.entries(cases)) await runCase(page, join(folder, name));
  await sentDuringFill(page, join(folder, "read-after"), local);
  await sentAfterAsking(page, join(folder, "asked"), local);
  await firstTurnHandsOver(page, join(folder, "first-handoff"), local);
}

/** Where the turn run writes its result, and the sites on this computer its agent may read. */
interface TurnRun {
  readonly result: string;
  readonly local: readonly string[];
}

/** Runs the turns in a hidden tab so they never take focus. */
export async function turnOfTab({ result, local }: TurnRun): Promise<void> {
  await closedWhileStopping();
  const window = new BrowserWindow({ show: false });
  const page = window.webContents;
  await quitAfterFailedStop(page, join(dirname(result), "quit"));
  await takeAtStart(page, join(dirname(result), "startup"));
  await failedTabNotice(page, join(dirname(result), "told"));
  await stopWhileEnding(page, join(dirname(result), "ending"));
  await formsOnTab(page, dirname(result), local);
  for (const handed of [true, false])
    await failedTakeNotice(page, join(dirname(result), "take"), handed);
  await closedDuringHandBack(page, join(dirname(result), "closed"), false);
  await closedDuringHandBack(page, join(dirname(result), "archive"), true);
  await readingDuringSave(page, dirname(result));
  await failedLookup(page, dirname(result));
  const changes: number[] = [];
  const runs = turnsOnPage(dirname(result), changes);
  const ongoing = new AbortController().signal;
  // The person takes the tab, and the read refused off the web lands before their take is kept.
  const taken = Effect.runFork(Effect.never);
  const takenTab = { run: 1, turnId: -1, owner: agentDrives(page, () => undefined) };
  runs.working.set(1, taken);
  runs.driven.set(1, takenTab);
  const taking = tookControl(runs, 1, takenTab);
  assert.deepEqual(changes, [1]);
  const ended = [offTheWeb(runs, 1, ongoing)];
  await taking;
  // The old turn can still be saving its end after it released the tab.
  stopDriving(runs, 1, takenTab);
  assert.equal(activityOf(runs, 1).turnId, takenTab.turnId);
  assert.equal(browserActivityOf(runs), "person");
  // The agent handed the tab over, as ac_handoff does, and a read refused off the web lands after.
  const handed = Effect.runFork(Effect.never);
  const handedTab = { run: 2, turnId: handed.id, owner: agentDrives(page, () => undefined) };
  runs.working.set(2, handed);
  runs.driven.set(2, handedTab);
  assert.deepEqual(browserActivityOf(runs), { application: "2", turnId: handed.id });
  handedTab.owner.toPerson();
  assert.equal(browserActivityOf(runs), "person");
  ended.push(offTheWeb(runs, 2, ongoing));
  // The tab is still the agent's when a read refused off the web lands, so the tools end the turn.
  const kept = Effect.runFork(Effect.never);
  const keptTab = { run: 3, turnId: kept.id, owner: agentDrives(page, () => undefined) };
  runs.working.set(3, kept);
  runs.driven.set(3, keptTab);
  const over = new AbortController();
  runs.ends.keep(kept, { over, tools: await failingServer() });
  const unhandled: unknown[] = [];
  process.once("unhandledRejection", (reason) => unhandled.push(reason));
  ended.push(offTheWeb(runs, 3, over.signal));
  assert.ok(over.signal.aborted);
  const stopped = [taken, handed, kept].map((turn) => runs.stoppedBy.get(turn) ?? "none");
  await runs.ends.stop(handed);
  const exit = await Effect.runPromise(Fiber.await(kept));
  assert.ok(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause));
  await assert.rejects(runs.ends.close(kept), /Failed to close tools/);
  await assert.rejects(runs.ends.stop(kept), /Failed to close tools/);
  // Let Node report any unhandled rejection to tab-host before the host exits.
  await setImmediate();
  assert.deepEqual(unhandled, []);
  handedTab.owner.stop();
  keptTab.owner.stop();
  window.destroy();
  writeFileSync(result, `${JSON.stringify({ stopped, ended })}\n`);
}
