import assert from "node:assert/strict";
import { mkdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Layer } from "effect";
import { addApplication } from "@applycalm/core/applications";
import { runsOf } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { readerManager } from "../../src/main/job-readers.ts";
import { jobRuns, nextTurnsOf, type JobRunOptions } from "../../src/main/job-run.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";
import { ownCodexOnly } from "./targets.ts";

const link = "https://orchard-lane.example/jobs/1";
const job = () =>
  addApplication({
    company: null,
    roleTitle: null,
    location: null,
    sourceUrl: link,
    status: "in_progress",
  });
const scope = (application: number) => ({
  application,
  link,
  turn: jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" }),
  tools: () => serveTools(Layer.empty),
});

const unexpected = () => assert.fail("No tab or takeover in a reading turn");

function setup() {
  const folder = testFolder("job-tools");
  const runs = join(folder, "runs");
  mkdirSync(runs);
  const workspace = openWorkspace(folder);
  const failures: unknown[] = [];
  const options: JobRunOptions = {
    folder,
    workspace,
    runs,
    harness: () => fakeHarness([]),
    targets: ownCodexOnly,
    agentOf: (pick) => runAgent(folder, { language: "en", appearance: "light" }, pick),
    tab: unexpected,
    takeFailed: unexpected,
    cleanupFailed: (error) => failures.push(error),
    changed: () => undefined,
    playbooks: [],
    heldForms: () => new Set(),
    appLanguage: () => "en",
  };
  return { options, workspace, failures };
}

void test("a hold can identify the latest run of its own application after another job starts", async () => {
  const { options, workspace } = setup();
  const first = await workspace(job());
  const other = await workspace(job());
  const jobs = jobRuns(options);
  try {
    await jobs.turnThenFit(scope(first));
    const run = (await workspace(runsOf(first))).at(-1);
    assert.ok(run);
    await jobs.turnThenFit(scope(other));
    assert.deepEqual(jobs.runForHold(first), { run: run.id, working: false });
    await jobs.turnThenFit(scope(first));
    const next = (await workspace(runsOf(first))).at(-1);
    assert.ok(next);
    assert.notEqual(next.id, run.id);
    assert.deepEqual(jobs.runForHold(first), { run: next.id, working: false });
  } finally {
    await jobs.quit();
  }
});

void test("a hold at tool startup precedes a failed turn even before the tab is claimed", async () => {
  const { options, workspace } = setup();
  const application = await workspace(job());
  const jobs = jobRuns(options);
  const failed = new Error("Tools failed to start");
  const turn = {
    ...scope(application),
    tools: async ({ run }: { run: number }) => {
      assert.deepEqual(jobs.runForHold(application), { run, working: true });
      throw failed;
    },
  };
  try {
    await assert.rejects(jobs.turnThenFit(turn), failed);
    assert.equal(jobs.runForHold(application).working, false);
  } finally {
    await jobs.quit();
  }
});

void test("an idle tab holding a new form cancels only older requests", async () => {
  const { options, workspace } = setup();
  const id = await workspace(job());
  const jobs = jobRuns(options);
  const older = jobs.stillCurrent(id);
  jobs.givePersonTab(id);
  const fresh = jobs.stillCurrent(id);
  assert.deepEqual([older(), fresh()], [false, true]);
  jobs.givePersonTab(id);
  assert.equal(fresh(), false);
});

void test("a failed automatic fill cannot leave its earlier answer queued", async () => {
  const { options, workspace } = setup();
  const id = await workspace(job());
  const runs = sharedRuns(options, readerManager(options.tab, options.changed));
  const { next, stillCurrent } = nextTurnsOf(runs, oneAtATime());
  const current = stillCurrent(id);
  renameSync(options.runs, join(options.folder, "moved"));
  const follow = { ...scope(id), sequence: { afterHold: current } };
  await assert.rejects(next.runIfIdle(follow), /ENOENT/);
  assert.equal(current(), false);
});

void test("a failed refresh during a job switch still stops the old harness before starting the next", async () => {
  const { options, workspace, failures } = setup();
  const first = await workspace(job());
  const second = await workspace(job());
  const ready = Promise.withResolvers<void>();
  let stopped = false;
  let started = false;
  let switching = false;
  const failure = new Error("Cannot refresh the previous job");
  const jobs = jobRuns({
    ...options,
    harness: () => {
      if (started) {
        assert.ok(stopped);
        return fakeHarness([]);
      }
      started = true;
      return fakeHarness([], {
        waits: true,
        released: async () => ready.resolve(),
        halted: async () => {
          stopped = true;
        },
      });
    },
    changed: (id) => {
      if (switching && id === first) {
        switching = false;
        throw failure;
      }
    },
  });
  const reading = jobs.turnThenFit(scope(first));
  try {
    await Promise.race([ready.promise, reading]);
    switching = true;
    await jobs.turnThenFit(scope(second));
    assert.equal(stopped, true);
    assert.deepEqual(failures, [failure]);
    await reading;
    const end = (await workspace(runsOf(first))).at(-1)?.events.at(-1);
    assert.equal(end?.kind === "ended" && end.reason, "otherApplication");
    assert.deepEqual(
      (await workspace(runsOf(second))).map((run) => run.state),
      ["ended"],
    );
  } finally {
    await jobs.quit();
    await reading;
  }
});

for (const reason of ["byPerson", "otherApplication"]) {
  const action = reason === "byPerson" ? "Stop" : "a job switch";
  void test(`${action} during the end write leaves one retry note`, async () => {
    const { options, workspace } = setup();
    const application = await workspace(job());
    const other = await workspace(job());
    const writing = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let hold = false;
    let launches = 0;
    const jobs = jobRuns({
      ...options,
      harness: () => {
        launches += 1;
        return fakeHarness([], {
          released: async () => {
            hold = launches === 1;
          },
        });
      },
      workspace: async (effect) => {
        if (hold) {
          hold = false;
          writing.resolve();
          await release.promise;
        }
        return workspace(effect);
      },
    });
    const reading = jobs.turnThenFit(scope(application));
    try {
      await Promise.race([writing.promise, reading]);
      assert.ok(jobs.working(application));
      if (reason === "byPerson") await jobs.stop(application);
      else await jobs.turnThenFit(scope(other));
      release.resolve();
      await reading;
      const [run] = await workspace(runsOf(application));
      const notes = run?.events.filter((event) => event.kind === "ended");
      assert.deepEqual(
        notes?.map((event) => event.reason),
        [reason],
      );
      await jobs.turnThenFit(scope(application));
      assert.equal((await workspace(runsOf(application))).length, 2);
    } finally {
      release.resolve();
      await jobs.quit();
      await reading;
    }
  });
}

for (const stage of ["folder removal", "page refresh"]) {
  void test(`failed ${stage} after a saved turn still allows follow-up work`, async () => {
    const { options, workspace, failures } = setup();
    const application = await workspace(job());
    let finishing = false;
    const failure = new Error("Cannot refresh the completed job");
    const moved = join(options.folder, "moved");
    const runs = sharedRuns(
      {
        ...options,
        cleanupFailed: (error) => {
          failures.push(error);
          if (stage === "folder removal") {
            unlinkSync(options.runs);
            renameSync(moved, options.runs);
          }
        },
        changed: () => {
          if (
            finishing &&
            failures.length === 0 &&
            stage === "page refresh" &&
            !runs.working.has(application)
          )
            throw failure;
        },
        harness: () =>
          fakeHarness([], {}, async () => {
            finishing = true;
            if (failures.length === 0 && stage === "folder removal") {
              renameSync(options.runs, moved);
              writeFileSync(options.runs, "No longer a directory");
            }
          }),
      },
      readerManager(options.tab, options.changed),
    );
    const { next } = nextTurnsOf(runs, oneAtATime());
    assert.equal(await next.runTurn(scope(application)), true);
    assert.equal((await workspace(runsOf(application))).at(-1)?.state, "ended");
    assert.equal(await next.runIfIdle(scope(application)), true);
    assert.deepEqual(
      (await workspace(runsOf(application))).map((run) => run.state),
      ["ended", "ended"],
    );
    assert.equal(failures.length, 1);
    if (stage === "folder removal") assert.match(String(failures[0]), /ENOTDIR/);
    else assert.equal(failures[0], failure);
  });
}

void test("a turn that no longer stands as it would start starts no run", async () => {
  const { options, workspace } = setup();
  const id = await workspace(job());
  const runs = sharedRuns(options, readerManager(options.tab, options.changed));
  const { next } = nextTurnsOf(runs, oneAtATime());
  assert.equal(await next.runIfIdle({ ...scope(id), stands: async () => false }), false);
  assert.deepEqual(await workspace(runsOf(id)), []);
  await next.runIfIdle({ ...scope(id), stands: async () => true });
  assert.equal((await workspace(runsOf(id))).length, 1);
});
