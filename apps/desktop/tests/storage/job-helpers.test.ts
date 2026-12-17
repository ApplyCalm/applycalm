// End-to-end storage + fake-harness tests for helper runner lifecycle (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { helperRunStatus, readHandoverBrief, stopChildRuns } from "@applycalm/core/helpers";
import { startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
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
