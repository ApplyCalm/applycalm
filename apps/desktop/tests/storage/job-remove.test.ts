// The end of an application's turns as the person deletes it (T3_FEATURES §2).
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { deleteApplication } from "@applycalm/core/delete";
import { runsOf } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Layer, ManagedRuntime } from "effect";
import { readerManager } from "../../src/main/job-readers.ts";
import { endings } from "../../src/main/job-remove.ts";
import { type JobRunOptions, jobRuns } from "../../src/main/job-run.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";
import { ownCodexOnly } from "./targets.ts";

const folder = testFolder("job-remove");
const TAB = 23;

/** Runs on a real workspace whose harness waits until its turn is stopped. */
async function waitingRuns(body: (made: Awaited<ReturnType<typeof setup>>) => Promise<void>) {
  const runtime = ManagedRuntime.make(storageLayer(folder));
  try {
    await body(await setup((effect) => runtime.runPromise(effect)));
  } finally {
    tabOwners.forget(TAB);
    await runtime.dispose();
  }
}

// Made-up data only (AGENTS.md, rule 8).
const link = "https://orchard-lane.example/jobs/1";

const fail = (error: unknown) => {
  throw error;
};

async function setup(workspace: Workspace) {
  const job = { company: null, roleTitle: null, location: null, sourceUrl: link };
  const application = await workspace(addApplication({ ...job, status: "in_progress" }));
  const ready = Promise.withResolvers<void>();
  const options: JobRunOptions = {
    takeFailed: fail,
    cleanupFailed: fail,
    workspace,
    folder,
    runs: folder,
    harness: () => fakeHarness([], { waits: true, released: async () => ready.resolve() }),
    targets: ownCodexOnly,
    agentOf: (pick) => runAgent(folder, { language: "en", appearance: "light" }, pick),
    tab: () => assert.fail("This turn has no browser tools"),
    changed: () => undefined,
    playbooks: [],
    heldForms: () => new Set(),
    appLanguage: () => "en",
  };
  const jobs = jobRuns(options);
  const start = () =>
    jobs.turnThenFit({
      application,
      link,
      turn: jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" }),
      tools: () => serveTools(Layer.empty),
    });
  const erase = () => workspace(deleteApplication(folder, application, join(folder, "aside")));
  return { workspace, options, application, jobs, start, erase, ready: ready.promise };
}

void test("what is remembered of the tab's applications goes with one only once it is deleted", () =>
  waitingRuns(async ({ options, application, erase }) => {
    const dropped: number[] = [];
    const readers = readerManager(options.tab, options.changed);
    const drop = (id: number) => void dropped.push(id);
    const { remove } = endings(sharedRuns(options, { ...readers, drop }), oneAtATime());
    const refused = remove(application, () => Promise.reject(new Error("The disk is full")));
    await assert.rejects(refused, /The disk is full/);
    assert.deepEqual(dropped, []);
    await remove(application, erase);
    assert.deepEqual(dropped, [application]);
  }));

void test("a delete ends the turn at work, then a turn asked for since starts nothing", () =>
  waitingRuns(async ({ workspace, application, jobs, start, erase, ready }) => {
    const turn = start();
    await Promise.race([ready, turn]);
    tabOwners.bindPrimary(TAB, application);
    const removed = jobs.remove(application, erase);
    const late = start();
    await Promise.all([removed, turn, late]);
    assert.equal(jobs.working(application), false);
    assert.equal(tabOwners.ownerOf(TAB), undefined);
    assert.equal(tabOwners.returnOwner(application), false, "no move back brings the tab");
    assert.deepEqual(await workspace(listApplications), []);
    // Each turn's own folder went with it.
    assert.deepEqual(
      readdirSync(folder).filter((name) => name.startsWith("job-")),
      [],
    );
  }));

void test("a delete that fails keeps the application, whose next turn starts", () =>
  waitingRuns(async ({ workspace, application, jobs, start, ready }) => {
    const refused = new Error("The disk refused.");
    await assert.rejects(
      jobs.remove(application, () => Promise.reject(refused)),
      refused,
    );
    const turn = start();
    await Promise.race([ready, turn]);
    assert.equal(jobs.working(application), true);
    await Promise.all([jobs.stop(application), turn]);
    assert.equal((await workspace(runsOf(application))).length, 1);
  }));

void test("a second delete of the same application ends as the first and erases nothing", () =>
  waitingRuns(async ({ application, jobs, start, erase, ready }) => {
    const turn = start();
    await Promise.race([ready, turn]);
    let erased = 0;
    const once = async () => {
      erased += 1;
      await erase();
    };
    await Promise.all([jobs.remove(application, once), jobs.remove(application, once), turn]);
    await jobs.remove(application, once);
    assert.equal(erased, 1);
    // No turn of it starts after the second one either.
    await start();
    assert.equal(jobs.working(application), false);
  }));

void test("a delete that failed can be asked for again", () =>
  waitingRuns(async ({ workspace, application, jobs, erase }) => {
    const refused = new Error("The disk refused.");
    const fails = () => Promise.reject(refused);
    await Promise.all([
      assert.rejects(jobs.remove(application, fails), refused),
      assert.rejects(jobs.remove(application, fails), refused),
    ]);
    await jobs.remove(application, erase);
    const left = await workspace(listApplications);
    assert.equal(
      left.some(({ id }) => id === application),
      false,
    );
  }));
