// End-to-end storage + fake-harness tests for helper runner lifecycle (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { addApplication } from "@applycalm/core/applications";
import {
  helperRunStatus,
  helpersOf,
  readHandoverBrief,
  stopChildRuns,
} from "@applycalm/core/helpers";
import { startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { createHelperRunner } from "../../src/main/job-helpers.ts";
import { openWorkspace } from "../../src/main/workspace.ts";

const NO_PROVIDERS = { read: async () => undefined, write: async () => undefined };
const APP = {
  company: "Harbor Grid",
  roleTitle: "Staff UI Engineer",
  location: null,
  sourceUrl: "https://jobs.example.com/harbor-grid/staff-ui",
  status: "in_progress" as const,
};

async function withHelperWorkspace(
  prefix: string,
  body: (ctx: {
    root: string;
    runsDir: string;
    workspace: ReturnType<typeof openWorkspace>;
    app: number;
    parentRun: number;
  }) => Promise<void>,
  harness = "codex",
) {
  const root = mkdtempSync(join(tmpdir(), `${prefix}-`));
  const runsDir = mkdtempSync(join(tmpdir(), `${prefix}-runs-`));
  const workspace = openWorkspace(root);
  try {
    const app = await workspace(addApplication(APP));
    const parentRun = await workspace(startRun(app, harness));
    await body({ root, runsDir, workspace, app, parentRun });
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(runsDir, { recursive: true, force: true });
  }
}

void test("OpenCode helpers stay with the parent harness and record its name", () =>
  withHelperWorkspace(
    "applycalm-opencode-helpers",
    async ({ root, runsDir, workspace, app, parentRun }) => {
      const runner = createHelperRunner({
        workspace,
        folder: root,
        runs: runsDir,
        harness: () => fakeHarness([], { says: "Reviewed" }),
        harnessId: "opencode",
        providers: undefined,
        application: app,
        parentRun,
        ended: new AbortController().signal,
      });
      try {
        for (const input of [{ task: "Review" }, { task: "Check", harness: "opencode" }]) {
          const started = await runner.delegate(input);
          assert.ok(started.ok);
          const recorded = await workspace(helperRunStatus(parentRun, started.taskId));
          assert.equal(recorded.harness, "opencode");
        }
        assert.equal((await runner.delegate({ task: "Review", harness: "codex" })).ok, false);
      } finally {
        await runner.stop();
      }
    },
    "opencode",
  ));

void test("createHelperRunner runs a read-only helper, refuses unsupported harness/model, and saves brief", () =>
  withHelperWorkspace(
    "applycalm-job-helpers",
    async ({ root, runsDir, workspace, app, parentRun }) => {
      const ended = new AbortController();
      let seenTask = "";
      let resolveSettled: (() => void) | undefined;
      const settled = new Promise<void>((resolve) => {
        resolveSettled = resolve;
      });
      const runner = createHelperRunner({
        workspace,
        folder: root,
        runs: runsDir,
        harnessId: "codex",
        harness: () =>
          fakeHarness(
            [{ name: "ac_profile_get", arguments: {} }],
            { says: "Profile confirms 5 years of accessible UI work." },
            async (task) => {
              seenTask = task;
            },
          ),
        providers: NO_PROVIDERS,
        application: app,
        parentRun,
        ended: ended.signal,
        onChanged: () => resolveSettled?.(),
      });

      assert.equal((await runner.delegate({ task: "Review CV", harness: "other" })).ok, false);
      assert.equal((await runner.delegate({ task: "Review CV", model: "gpt-5-pro" })).ok, false);
      const started = await runner.delegate({
        task: "Verify years of UI experience against profile.",
      });
      assert.equal(started.ok, true);
      if (!started.ok) return;

      await settled;
      const done = await runner.status(started.taskId);
      assert.equal(done.ok, true);
      if (!done.ok) return;
      assert.equal(done.status, "ended");
      assert.equal(done.result, "Profile confirms 5 years of accessible UI work.");
      assert.ok(seenTask.includes("Harbor Grid"));

      const brief = await workspace(readHandoverBrief(started.taskId));
      assert.equal(brief?.company, "Harbor Grid");
    },
  ));

void test("non-completed helper turn status is stored as failed without partial output", () =>
  withHelperWorkspace(
    "applycalm-job-helpers-fail",
    async ({ root, runsDir, workspace, app, parentRun }) => {
      const ended = new AbortController();
      let resolveSettled: (() => void) | undefined;
      const settled = new Promise<void>((resolve) => {
        resolveSettled = resolve;
      });
      const runner = createHelperRunner({
        workspace,
        folder: root,
        runs: runsDir,
        harnessId: "codex",
        harness: () => fakeHarness([], { says: "partial output", ended: "failed" }),
        providers: NO_PROVIDERS,
        application: app,
        parentRun,
        ended: ended.signal,
        onChanged: () => resolveSettled?.(),
      });
      const started = await runner.delegate({ task: "Check gaps" });
      assert.equal(started.ok, true);
      if (!started.ok) return;
      await settled;
      const status = await runner.status(started.taskId);
      assert.equal(status.ok, true);
      if (!status.ok) return;
      assert.equal(status.status, "failed");
      assert.equal(status.result, null);
    },
  ));

void test("aborting the parent turn and calling stop drains in-flight helpers cleanly", () =>
  withHelperWorkspace(
    "applycalm-job-helpers-abort",
    async ({ root, runsDir, workspace, app, parentRun }) => {
      const ended = new AbortController();
      const runner = createHelperRunner({
        workspace,
        folder: root,
        runs: runsDir,
        harnessId: "codex",
        harness: () => fakeHarness([], { waits: true }),
        providers: NO_PROVIDERS,
        application: app,
        parentRun,
        ended: ended.signal,
      });

      const started = await runner.delegate({ task: "Slow review task" });
      assert.equal(started.ok, true);
      if (!started.ok) return;

      ended.abort();
      await runner.stop();
      await workspace(stopChildRuns(parentRun));

      const status = await runner.status(started.taskId);
      assert.equal(status.ok, true);
      if (!status.ok) return;
      assert.equal(status.status, "ended");
      assert.equal((await runner.delegate({ task: "Too late" })).ok, false);
    },
  ));

void test("the person's stop ends one helper alone, and the agent that asked hears who stopped it", () =>
  withHelperWorkspace(
    "applycalm-job-helpers-stop-one",
    async ({ root, runsDir, workspace, app, parentRun }) => {
      let changes = 0;
      const runner = createHelperRunner({
        workspace,
        folder: root,
        runs: runsDir,
        harnessId: "codex",
        harness: () => fakeHarness([], { waits: true }),
        providers: NO_PROVIDERS,
        application: app,
        parentRun,
        ended: new AbortController().signal,
        onChanged: () => {
          changes += 1;
        },
      });
      try {
        const first = await runner.delegate({ task: "Check the gaps." });
        const second = await runner.delegate({ task: "Compare the roles." });
        assert.ok(first.ok && second.ok);
        const working = await workspace(helpersOf(app));
        assert.deepEqual(
          working.map(({ task, state }) => [task, state]),
          [
            ["Check the gaps.", "working"],
            ["Compare the roles.", "working"],
          ],
        );

        await runner.stopOne(first.taskId);
        const stopped = await workspace(helpersOf(app));
        assert.deepEqual(
          stopped.map(({ state }) => state),
          ["byPerson", "working"],
        );
        assert.equal(changes, 1, "the page hears that it ended");
        const heard = await runner.status(first.taskId);
        assert.ok(heard.ok);
        assert.equal(heard.status, "ended");
        assert.match(heard.result ?? "", /The person stopped this helper/);
        // A second press, or one on a helper of another turn, changes nothing.
        await runner.stopOne(first.taskId);
        await runner.stopOne(first.taskId + 100);
        // The turn goes on, so it can still ask for help.
        assert.equal((await runner.delegate({ task: "Read the skills." })).ok, true);
      } finally {
        await runner.stop();
      }
      const over = await workspace(helpersOf(app));
      assert.deepEqual(
        over.map(({ state }) => state),
        ["byPerson", "turnEnded", "turnEnded"],
      );
    },
  ));

const refuseStop = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TRIGGER refuse_stop BEFORE UPDATE ON agent_runs
              BEGIN SELECT RAISE(ABORT, 'Cannot save the stop'); END`;
});
const allowStop = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DROP TRIGGER refuse_stop`;
});
const statesIn = async (workspace: ReturnType<typeof openWorkspace>, app: number) =>
  (await workspace(helpersOf(app))).map(({ state }) => state);

void test("a Stop the app could not save fails for the person, ends the helper, and a second one saves it", () =>
  withHelperWorkspace(
    "applycalm-job-helpers-unsaved-stop",
    async ({ root, runsDir, workspace, app, parentRun }) => {
      let changes = 0;
      const runner = createHelperRunner({
        workspace,
        folder: root,
        runs: runsDir,
        harnessId: "codex",
        harness: () => fakeHarness([], { waits: true }),
        providers: NO_PROVIDERS,
        application: app,
        parentRun,
        ended: new AbortController().signal,
        onChanged: () => {
          changes += 1;
        },
      });
      try {
        const helper = await runner.delegate({ task: "Check the gaps." });
        assert.ok(helper.ok);
        await workspace(refuseStop);
        await assert.rejects(runner.stopOne(helper.taskId));
        assert.deepEqual(readdirSync(runsDir), [], "the helper ended and left no folder");
        assert.equal(changes, 1);
        await assert.rejects(runner.stopOne(helper.taskId), "it is still not saved");
        assert.deepEqual(await statesIn(workspace, app), ["working"]);

        await workspace(allowStop);
        await runner.stopOne(helper.taskId);
        assert.deepEqual(await statesIn(workspace, app), ["byPerson"]);
        assert.equal(changes, 2, "the page hears that it is stopped");
      } finally {
        await runner.stop();
      }
    },
  ));

void test("a Stop pressed while a helper is still starting holds, and the helper does no work", () =>
  withHelperWorkspace(
    "applycalm-job-helpers-early-stop",
    async ({ root, runsDir, workspace, app, parentRun }) => {
      let worked = 0;
      const runner = createHelperRunner({
        workspace,
        folder: root,
        runs: runsDir,
        harnessId: "codex",
        harness: () =>
          fakeHarness([], { waits: true }, async () => {
            worked += 1;
          }),
        providers: NO_PROVIDERS,
        application: app,
        parentRun,
        ended: new AbortController().signal,
      });
      try {
        const starting = runner.delegate({ task: "Check the gaps." });
        // The parent is the only run, so the helper's is the next one.
        await runner.stopOne(parentRun + 1);
        assert.deepEqual(await statesIn(workspace, app), ["byPerson"]);
        const started = await starting;
        assert.ok(started.ok);
        const heard = await runner.status(started.taskId);
        assert.ok(heard.ok);
        assert.match(heard.result ?? "", /The person stopped this helper/);
        assert.equal(worked, 0);
      } finally {
        await runner.stop();
      }
    },
  ));

void test("a helper its turn ended while starting makes no folder and starts no AI", () =>
  withHelperWorkspace(
    "applycalm-job-helpers-late-start",
    async ({ root, runsDir, workspace, app, parentRun }) => {
      const runner = createHelperRunner({
        workspace,
        folder: root,
        runs: runsDir,
        harnessId: "codex",
        harness: () => assert.fail("The helper's AI started"),
        providers: { read: () => assert.fail("The helper read where its text goes") },
        application: app,
        parentRun,
        ended: new AbortController().signal,
      });
      const before = statSync(runsDir, { bigint: true }).mtimeNs;
      const starting = runner.delegate({ task: "Check the gaps." });
      await runner.stop();
      await starting;
      assert.deepEqual(await statesIn(workspace, app), ["turnEnded"]);
      assert.equal(statSync(runsDir, { bigint: true }).mtimeNs, before);
    },
  ));

void test("a Stop pressed while the app reads where the text goes starts no AI", () =>
  withHelperWorkspace(
    "applycalm-job-helpers-stop-read",
    async ({ root, runsDir, workspace, app, parentRun }) => {
      let started = 0;
      const pressed = Promise.withResolvers<void>();
      const read = async () => {
        pressed.resolve(runner.stopOne(parentRun + 1));
        // The press reaches the helper before the read answers.
        await setImmediate();
        return undefined;
      };
      const runner = createHelperRunner({
        workspace,
        folder: root,
        runs: runsDir,
        harnessId: "codex",
        harness: () => {
          started += 1;
          return fakeHarness([], { waits: true });
        },
        providers: { read },
        application: app,
        parentRun,
        ended: new AbortController().signal,
      });
      await runner.delegate({ task: "Check the gaps." });
      await pressed.promise;
      assert.equal(started, 0);
      assert.deepEqual(await statesIn(workspace, app), ["byPerson"]);
    },
  ));
