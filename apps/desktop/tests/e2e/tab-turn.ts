// What tab-host.ts has a turn's tools and the person do at once, for turn-person.e2e.ts, with a
// real tab and the workspace's real file: a read or a move refused off the public web lands while
// the person's Take control is still looked up, one lands after the agent handed the tab over, and
// one lands while the tab is the agent's (Question 77). It writes how each turn was stopped, or
// "none", and whether the tools ended it, to the file the test names.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { agentDrives } from "@applycalm/browser-engine/owner";
import { addApplication } from "@applycalm/core/applications";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { runsOf } from "@applycalm/core/runs";
import { moveApplication } from "@applycalm/core/tracking";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Cause, Effect, Exit, Fiber, Layer } from "effect";
import { SqlClient, SqlError } from "effect/sql";
import { BrowserWindow, type WebContents } from "electron";
import { described } from "../../src/main/error-log.ts";
import { type JobRuns, jobRuns, settleClosed } from "../../src/main/job-run.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import {
  browserActivityOf,
  type Driven,
  offTheWeb,
  tookControl,
} from "../../src/main/job-tools.ts";
import type { StoppedBy } from "../../src/main/job-turn-end.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { turnEnds } from "../../src/main/turn-ends.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";

type Turn = Fiber.Fiber<string, unknown>;

/** Another application starts while the refused turn is still stopping. */
async function closedWhileStopping() {
  const starting = oneAtATime();
  const fiber = Effect.runFork(Effect.never);
  const runs = {
    working: new Map<number, Turn>([[4, fiber]]),
    stoppedBy: new WeakMap<Turn, StoppedBy>(),
    ends: turnEnds(),
    driven: new Map<number, Driven>(),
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

/** The server fails as it closes. Only the caller awaiting the stop should see the error. */
async function failingServer() {
  const tools = await serveTools(
    Layer.effectDiscard(Effect.addFinalizer(() => Effect.die(new Error("Failed to close tools")))),
  );
  const reply = await fetch(tools.url, {
    method: "POST",
    headers: { authorization: tools.authorization },
  });
  await reply.arrayBuffer();
  return tools;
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
      options: { workspace, changed: (id: number) => assert.equal(id, 1) },
      working: new Map<number, Turn>([[1, turn]]),
      stoppedBy: new WeakMap<Turn, StoppedBy>(),
      ends: turnEnds(),
      driven: new Map([[1, driven]]),
      taken: new Map<number, number>(),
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

async function pressIn(page: WebContents) {
  const noted = once(page, "before-input-event");
  page.sendInputEvent({ type: "keyDown", keyCode: "a" });
  await noted;
  page.sendInputEvent({ type: "keyUp", keyCode: "a" });
}

const startupJob = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://orchard-lane.example/jobs/1",
  status: "in_progress" as const,
};

const foldersOf = (folder: string) => readdirSync(folder).filter((name) => name.startsWith("job-"));

async function leaveAtStart(
  page: WebContents,
  jobs: JobRuns,
  workspace: Workspace,
  folder: string,
) {
  const application = await workspace(addApplication(startupJob));
  const link = startupJob.sourceUrl;
  let leaving: Promise<boolean> | undefined;
  let atMove: string[] | undefined;
  let server: string | undefined;
  await jobs.turnThenFit({
    application,
    link,
    turn: jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" }),
    tools: async ({ drive }) => {
      drive();
      await pressIn(page);
      leaving = jobs.leaveWork(
        application,
        async () => {
          atMove = foldersOf(folder);
          await workspace(moveApplication(application, "archived"));
        },
        () => true,
      );
      const tools = await serveTools(Layer.empty);
      server = tools.url;
      return tools;
    },
  });
  assert.equal(await leaving, true);
  assert.deepEqual(atMove, []);
  assert.ok(server);
  await assert.rejects(fetch(server), /fetch failed/);
}

async function overlappingStarts(
  page: WebContents,
  jobs: JobRuns,
  workspace: Workspace,
  folder: string,
) {
  const application = await workspace(addApplication(startupJob));
  const link = startupJob.sourceUrl;
  const turn = jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" });
  const current = jobs.stillCurrent(application);
  let queued: Promise<void> | undefined;
  let closing: Promise<string[]> | undefined;
  const start = (close: boolean) =>
    jobs.turnThenFit({
      application,
      link,
      turn,
      tools: async ({ drive }) => {
        drive();
        if (close) {
          await workspace(keepPostingAnswer(application, "closed"));
          closing = jobs.settle(application).then(() => foldersOf(folder));
        } else queued = jobs.goOnUnlessAtWork(application, link, current);
        await pressIn(page);
        return serveTools(Layer.empty);
      },
    });
  await start(false);
  await queued;
  await start(true);
  const atClose = await closing;
  const runs = await workspace(runsOf(application));
  assert.deepEqual(
    runs.map((run) => run.events.find((event) => event.kind === "ended")?.reason),
    ["tookControl", "postingClosed"],
  );
  assert.equal(current(), false);
  assert.deepEqual(atClose, []);
}

async function duringStart(jobs: JobRuns, application: number, page: WebContents, input: string) {
  if (input === "stop") await jobs.stop(application);
  if (input === "button") {
    const activity = jobs.browserActivity();
    assert.ok(typeof activity === "object", "Take control must reach the starting fill");
    assert.equal(jobs.activity(application).turnId, activity.turnId);
    await jobs.takeControl(activity);
  }
  if (input === "key") await pressIn(page);
  if (input === "bar") await jobs.takeControl();
  if (input === "held") jobs.givePersonTab(application);
}

async function beforeSave(
  page: WebContents,
  jobs: JobRuns,
  application: number,
  other?: () => Promise<void>,
) {
  const ready = Promise.withResolvers<{ link: string; current: () => boolean }>();
  const current = jobs.stillCurrent(application);
  const waiting = jobs.handBack(application, ready.promise);
  const activity = jobs.browserActivity();
  assert.ok(typeof activity === "object");
  assert.equal(jobs.personDrives(), false);
  if (other) {
    await other();
    assert.equal(jobs.activity(application).drives, false, "a later turn supersedes Hand back");
  } else {
    await pressIn(page);
    assert.equal(jobs.personDrives(), true);
    assert.equal(jobs.browserActivity(), "person");
  }
  assert.equal(current(), false);
  ready.resolve({ link: startupJob.sourceUrl, current });
  await waiting;
  assert.equal(jobs.browserActivity(), "idle");
}

async function takeAtStart(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const link = startupJob.sourceUrl;
  const application = await workspace(addApplication(startupJob));
  const tasks: string[] = [];
  let launches = 0;
  const changes: number[] = [];
  const jobs = jobRuns({
    workspace,
    folder,
    runs: folder,
    harness: () => {
      launches += 1;
      return fakeHarness([], {}, async (task) => {
        tasks.push(task);
      });
    },
    agentOf: (pick) => runAgent(folder, { language: "en", appearance: "light" }, pick),
    tab: () => page,
    changed: (id) => changes.push(id),
    playbooks: [],
    appLanguage: () => "en",
  });
  assert.equal(jobs.browserActivity(), "idle");
  assert.deepEqual(changes, []);
  await page.loadURL("about:blank");
  await beforeSave(page, jobs, application);
  await beforeSave(page, jobs, application, () => leaveAtStart(page, jobs, workspace, folder));
  await overlappingStarts(page, jobs, workspace, folder);
  assert.equal(launches, 0);
  assert.equal(tasks.length, 0);
  const turn = jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" });
  for (const input of ["stop", "button", "key", "bar", "resume", "held"]) {
    const before: number = tasks.length;
    const taken = input === "key" || input === "bar" || input === "button";
    await jobs.turnThenFit({
      application,
      link,
      turn,
      tools: async ({ drive }) => {
        const owner = drive();
        assert.equal(jobs.working(application), false);
        await duringStart(jobs, application, page, input);
        assert.equal(owner.isPersons(), input !== "resume");
        return serveTools(Layer.empty);
      },
    });
    assert.equal(tasks.length - before, taken || input === "stop" ? 0 : 1, input);
    const run = (await workspace(runsOf(application))).at(-1);
    assert.equal(run?.state, "ended");
    const ending = run?.events.find((event) => event.kind === "ended");
    assert.equal(ending?.reason, taken ? "tookControl" : input === "stop" ? "byPerson" : undefined);
    assert.equal(jobs.browserActivity(), "idle");
    assert.equal(jobs.activity(application).drives, false);
    assert.equal(launches, tasks.length);
    assert.deepEqual(foldersOf(folder), []);
  }
}

function turnsOnPage(folder: string, changes: number[]) {
  return {
    options: {
      workspace: openWorkspace(join(folder, "workspace")),
      changed: (application: number) => changes.push(application),
    },
    working: new Map<number, Turn>(),
    stoppedBy: new WeakMap<Turn, StoppedBy>(),
    ends: turnEnds(),
    driven: new Map<number, Driven>(),
    taken: new Map<number, number>(),
  };
}

/** Runs the turns in a hidden tab so they never take focus. */
export async function turnOfTab({ result }: { result: string }): Promise<void> {
  await closedWhileStopping();
  const window = new BrowserWindow({ show: false });
  const page = window.webContents;
  await takeAtStart(page, join(dirname(result), "startup"));
  await failedLookup(page, dirname(result));
  const changes: number[] = [];
  const runs = turnsOnPage(dirname(result), changes);
  const ongoing = new AbortController().signal;
  // The person takes the tab, and the read refused off the web lands before their take is kept.
  const taken = Effect.runFork(Effect.never);
  const takenTab = { run: 1, turnId: taken.id, owner: agentDrives(page, () => undefined) };
  runs.working.set(1, taken);
  runs.driven.set(1, takenTab);
  const taking = tookControl(runs, 1, takenTab);
  assert.deepEqual(changes, [1]);
  const ended = [offTheWeb(runs, 1, ongoing)];
  await taking;
  takenTab.owner.stop();
  // The old turn can still be saving its end after it released the tab.
  runs.driven.delete(1);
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
