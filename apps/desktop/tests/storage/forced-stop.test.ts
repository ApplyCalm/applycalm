// An agent that does not answer Stop: the person's Force stop ends its turn, and whatever else has
// to wait for the turn ends it by itself (docs/T3_FEATURES.md §3). Made-up data only.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, mock, test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { deleteApplication } from "@applycalm/core/delete";
import { helpersOf } from "@applycalm/core/helpers";
import { addRunEvent, endRun, runsOf, startRun } from "@applycalm/core/runs";
import { type FakeEnd, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { askHelper } from "../../src/main/job-agent.ts";
import { phoneAsker } from "../../src/main/asker.ts";
import { requestOrder } from "../../src/main/job-request-order.ts";
import { jobRuns } from "../../src/main/job-run.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { PATIENCE_MS } from "../../src/main/turn-ends.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { pidsOnce, plantAgent } from "../stubborn-agent.ts";
import { emptyServer, inWorkspace, setup, words } from "./job-run-setup.ts";

const SETTINGS: Settings = { language: "en", appearance: "light" };

afterEach(() => mock.timers.reset());

/** The time an agent has to answer its stop passes. */
const patienceEnds = () => mock.timers.tick(PATIENCE_MS);

/** Runs `body` with an application whose first turn never lets go once it is stopped. */
const stubborn = (
  body: (at: Awaited<ReturnType<typeof atWork>>) => Promise<void>,
  agent?: (folder: string) => string,
) =>
  inWorkspace(async (workspace, folder) => {
    const at = await atWork(workspace, folder, agent?.(folder));
    // Only from here, so nothing before the stop waits on a clock that stands.
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      await body(at);
    } finally {
      mock.timers.reset();
      at.late();
      await at.jobs.quit();
    }
  });

async function atWork(workspace: Workspace, folder: string, program?: string) {
  const ready = Promise.withResolvers<void>();
  const late = Promise.withResolvers<void>();
  const first: FakeEnd = {
    says: "I read the job.",
    waits: true,
    reads: async () => undefined,
    released: async () => ready.resolve(),
    ...(program === undefined ? { halted: () => late.promise } : { program }),
  };
  const ends = [first];
  const { options, application, link } = await setup(workspace, folder, () =>
    fakeHarness([], ends.shift() ?? {}),
  );
  let told = 0;
  const jobs = jobRuns({ ...options, changed: () => void (told += 1) });
  const { stop } = requestOrder(jobs, new Map());
  const scope = (id: number) => ({
    application: id,
    link,
    turn: words(link),
    tools: emptyServer,
  });
  const turn = jobs.turnThenFit(scope(application));
  await ready.promise;
  const asked = String(application);
  const { turnId } = jobs.activity(application);
  return {
    workspace,
    folder,
    jobs,
    application,
    link,
    turn,
    /** How often the page was told to read the application again. */
    told: () => told,
    erase: () => workspace(deleteApplication(folder, application, join(folder, "aside"))),
    /** The harness lets go at last. */
    late: late.resolve,
    stop: () => stop({ application: asked, turnId }),
    stopOnPhone: () =>
      stop(
        { application: asked, turnId },
        phoneAsker(() => true, 1),
      ),
    force: () => stop({ application: asked, turnId, force: true }),
    again: (id = application) => jobs.turnThenFit(scope(id)),
    ended: async (id = application) =>
      (await workspace(runsOf(id))).map(({ state, events }) => [
        state,
        ...events.filter(({ kind }) => kind === "ended").map(({ at: _at, ...event }) => event),
      ]),
  };
}

const FORCED = { kind: "ended", reason: "byPerson", forced: true };
const STOPPED = { kind: "ended", reason: "byPerson" };

void test("an agent that ignores Stop is forced to end, and the application goes on at once", () =>
  stubborn(async (at) => {
    assert.equal(at.jobs.activity(at.application).stopping, undefined);
    const before = at.told();
    const stopped = at.stop();
    const asked = at.jobs.activity(at.application);
    assert.deepEqual([asked.stopping, asked.ignoresStop], [true, undefined]);
    assert.ok(at.told() > before, "The page is not told that the turn stops");
    patienceEnds();
    const waiting = at.jobs.activity(at.application);
    assert.deepEqual([waiting.working, waiting.stopping, waiting.ignoresStop], [true, true, true]);
    await Promise.all([at.force(), at.force(), stopped]);
    await at.turn;
    assert.deepEqual(at.jobs.activity(at.application), {
      working: false,
      drives: false,
      personsTab: false,
    });
    assert.deepEqual(await at.ended(), [["ended", FORCED]]);
    const [run] = await at.workspace(runsOf(at.application));
    assert.ok(run);
    assert.ok(
      run.events.some((event) => event.kind === "agent" && event.text === "I read the job."),
    );
    await at.again();
    assert.deepEqual(await at.ended(), [["ended", FORCED], ["ended"]]);
    // What the old agent still does belongs to no run.
    at.late();
    await assert.rejects(at.workspace(addRunEvent(run.id, { kind: "agent", text: "Late" })));
    assert.equal(at.jobs.activity(at.application).takesWords, undefined);
  }));

void test("a Force stop before the agent had its time, or for an earlier turn, is a Stop or nothing", () =>
  stubborn(async (at) => {
    const forced = at.force();
    assert.equal(at.jobs.activity(at.application).ignoresStop, undefined);
    at.late();
    await Promise.all([forced, at.turn]);
    assert.deepEqual(await at.ended(), [["ended", STOPPED]]);
    await at.force();
    assert.deepEqual(await at.ended(), [["ended", STOPPED]]);
  }));

void test("a Stop pressed on a phone, which has no Force stop, forces itself", () =>
  stubborn(async (at) => {
    const stopped = at.stopOnPhone();
    patienceEnds();
    await Promise.all([stopped, at.turn]);
    assert.deepEqual(await at.ended(), [["ended", STOPPED]]);
  }));

void test("a turn that lets go as Force stop is pressed ends once", () =>
  stubborn(async (at) => {
    const stopped = at.stop();
    patienceEnds();
    at.late();
    await Promise.all([at.force(), stopped, at.turn]);
    assert.equal((await at.ended()).length, 1);
    assert.equal(at.jobs.working(at.application), false);
  }));

void test("another application's turn starts once the agent before it was ended by force", () =>
  stubborn(async (at) => {
    const job = { company: null, roleTitle: null, location: null, sourceUrl: at.link };
    const other = await at.workspace(addApplication({ ...job, status: "in_progress" }));
    const stopped = at.stop();
    const next = at.again(other);
    patienceEnds();
    // The next turn may reach its handover only after that, and it waits no second time.
    await Promise.all([next, stopped, at.turn]);
    assert.deepEqual(await at.ended(other), [["ended"]]);
    assert.deepEqual(await at.ended(), [["ended", STOPPED]]);
  }));

void test("the app quits past an agent that ignores its stop", () =>
  stubborn(async (at) => {
    const stopped = at.stop();
    patienceEnds();
    await Promise.all([at.jobs.quit(), stopped, at.turn]);
    assert.deepEqual(await at.ended(), [["ended", STOPPED]]);
  }));

void test("an application is deleted past an agent that ignores its stop", () =>
  stubborn(async (at) => {
    const stopped = at.stop();
    patienceEnds();
    await at.jobs.remove(at.application, () => at.erase());
    await Promise.all([stopped, at.turn]);
    assert.deepEqual(await at.workspace(runsOf(at.application)), []);
  }));

void test("a helper that ignores its stop is ended by force", () =>
  inWorkspace(async (workspace, folder) => {
    const ready = Promise.withResolvers<void>();
    const asked = Promise.withResolvers<void>();
    const late = Promise.withResolvers<void>();
    const { options, application } = await setup(workspace, folder, () =>
      fakeHarness([], {
        waits: true,
        released: async () => ready.resolve(),
        halted: () => {
          asked.resolve();
          return late.promise;
        },
      }),
    );
    const jobs = jobRuns({ ...options, changed: () => undefined });
    const services = {
      workspace,
      runs: jobs,
      settings: () => SETTINGS,
      agentOf: (picked: Parameters<typeof runAgent>[2]) => runAgent(folder, SETTINGS, picked),
      piLevels: () => undefined,
      cliListed: () => true,
      cliLevels: () => ["low"],
      directModels: new Map(),
    };
    await workspace(endRun(await workspace(startRun(application, "codex")), "ended"));
    await askHelper(services, {
      application: String(application),
      text: "Is three years enough?",
      agent: { cli: "claude", model: "claude/opus" },
      to: "claude",
    });
    await ready.promise;
    mock.timers.enable({ apis: ["setTimeout"] });
    const stopped = jobs.stop(application);
    await asked.promise;
    patienceEnds();
    // The helper's own limit runs on the real clock, which clears it.
    mock.timers.reset();
    await stopped;
    mock.timers.reset();
    const helpers = await workspace(helpersOf(application));
    late.resolve();
    await jobs.quit();
    assert.deepEqual(
      helpers.map(({ state }) => state),
      ["turnEnded"],
    );
  }));

/** Whether the program `pid` still runs. */
function runs(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

/** Where the made-up agent of `folder` says which programs run. */
const pidsOf = (folder: string) => join(folder, "agent-pids");

function planted(folder: string): string {
  mkdirSync(pidsOf(folder));
  return plantAgent(pidsOf(folder), process.execPath);
}

void test("a force stop leaves none of the agent's programs, and leaves another agent's alone", () =>
  stubborn(async (at) => {
    mock.timers.reset();
    const theirs = join(at.folder, "theirs");
    mkdirSync(theirs);
    const other = spawn(planted(theirs), { stdio: "ignore" });
    const mine = await pidsOnce(pidsOf(at.folder));
    const others = await pidsOnce(pidsOf(theirs));
    mock.timers.enable({ apis: ["setTimeout"] });
    const stopped = at.stop();
    patienceEnds();
    mock.timers.reset();
    assert.equal(at.jobs.activity(at.application).ignoresStop, true);
    assert.ok(mine.every(runs), "The agent runs on after Stop");
    await Promise.all([at.force(), stopped, at.turn]);
    assert.deepEqual(mine.filter(runs), []);
    assert.ok(others.every(runs) && other.exitCode === null);
    assert.deepEqual(await at.ended(), [["ended", FORCED]]);
  }, planted));
