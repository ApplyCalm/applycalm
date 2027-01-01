// The end of an application's turns as the person deletes it (T3_FEATURES §2).
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { sendOn } from "@applycalm/core/agent-messages";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { deleteApplication } from "@applycalm/core/delete";
import { runsOf, startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { readerManager } from "../../src/main/job-readers.ts";
import { endings } from "../../src/main/job-remove.ts";
import { type JobRunOptions, jobRuns } from "../../src/main/job-run.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { emptyServer, inWorkspace, setup as jobSetup, words } from "./job-run-setup.ts";

const TAB = 23;

/** Runs on a real workspace whose harness waits until its turn is stopped. */
const waitingRuns = (body: (made: Awaited<ReturnType<typeof setup>>) => Promise<void>) =>
  inWorkspace(async (workspace, folder) => {
    try {
      await body(await setup(workspace, folder));
    } finally {
      tabOwners.forget(TAB);
    }
  });

async function setup(workspace: Workspace, folder: string) {
  const ready = Promise.withResolvers<void>();
  const harness = () => fakeHarness([], { waits: true, released: async () => ready.resolve() });
  const made = await jobSetup(workspace, folder, harness);
  const { application, link } = made;
  const options: JobRunOptions = { ...made.options, changed: () => undefined };
  const jobs = jobRuns(options);
  const start = () =>
    jobs.turnThenFit({ application, link, turn: words(link), tools: emptyServer });
  const erase = () => workspace(deleteApplication(folder, application, join(folder, "aside")));
  return { workspace, folder, options, application, jobs, start, erase, ready: ready.promise };
}

void test("what is remembered of the tab's applications goes with one only once it is deleted", () =>
  waitingRuns(async ({ options, application, erase }) => {
    const dropped: number[] = [];
    const readers = readerManager(options.changed);
    const drop = (id: number) => void dropped.push(id);
    const { remove } = endings(sharedRuns(options, { ...readers, drop }), oneAtATime());
    const refused = remove(application, () => Promise.reject(new Error("The disk is full")));
    await assert.rejects(refused, /The disk is full/);
    assert.deepEqual(dropped, []);
    await remove(application, erase);
    assert.deepEqual(dropped, [application]);
  }));

void test("a delete takes back the card of a message for it in another application", () =>
  waitingRuns(async ({ workspace, options, application, erase }) => {
    const job = { company: "Harbor", roleTitle: "Designer", location: null, sourceUrl: null };
    const from = await workspace(addApplication({ ...job, status: "in_progress" }));
    const run = await workspace(startRun(from, "codex"));
    const shown = Promise.withResolvers<void>();
    const runs = sharedRuns(
      { ...options, changed: (id) => (id === from ? shown.resolve() : undefined) },
      readerManager(options.changed),
    );
    const still = new AbortController().signal;
    const turn = { application: from, run, ended: still, onSite: async () => true };
    const message = { to: application, text: "The notice period is two months now." };
    const ask = { kind: "message", ...message, company: "Kestrel", role: null } as const;
    const ended = runs.approvals.askingToSend(turn)(ask, still, sendOn({ from, ...message }));
    await shown.promise;
    const { remove } = endings(runs, oneAtATime());
    const refused = remove(application, () => Promise.reject(new Error("The disk is full")));
    await assert.rejects(refused, /The disk is full/);
    assert.equal(runs.approvals.waitingApprovals(from).length, 1);
    await remove(application, erase);
    assert.deepEqual(runs.approvals.waitingApprovals(from), []);
    assert.equal(await ended, "unanswered");
  }));

void test("a delete ends the turn at work, then a turn asked for since starts nothing", () =>
  waitingRuns(async ({ workspace, folder, application, jobs, start, erase, ready }) => {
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

void test("a failed line refresh reports the error and leaves a committed delete complete", () =>
  waitingRuns(async ({ options, application, erase, workspace }) => {
    const errors: unknown[] = [];
    const takeFailed = (error: unknown) => void errors.push(error);
    const runs = sharedRuns({ ...options, takeFailed }, readerManager(options.changed));
    const failure = new Error("The line could not be read");
    const { remove } = endings(runs, oneAtATime(), {
      forget: (id) => assert.equal(id, application),
      next: () => Promise.reject(failure),
    });
    const first = remove(application, erase);
    await first;
    assert.deepEqual(await workspace(listApplications), []);
    assert.equal(remove(application, erase), first);
    assert.deepEqual(errors, [failure]);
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
