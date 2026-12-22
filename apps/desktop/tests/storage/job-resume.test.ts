// The applications the app closed on go on one after another (ROADMAP, Phase 2).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { goesOn } from "@applycalm/core/resume";
import { endRun, endWorkingRuns, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { moveApplication } from "@applycalm/core/tracking";
import { ManagedRuntime } from "effect";
import type { NextTurns } from "../../src/main/job-next.ts";
import { resumed } from "../../src/main/job-resume.ts";
import type { AnyScope } from "../../src/main/job-run.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

const folder = testFolder("job-resume");

// Made-up data only (AGENTS.md, rule 8).
const cutOffJob = (workspace: Workspace, slug: string) =>
  workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: `https://orchard-lane.example/jobs/${slug}`,
      status: "in_progress",
    }),
  ).then(async (id) => {
    await workspace(startRun(id, "codex"));
    return id;
  });

void test("the turns the app closed on go on one after another, without one archived meanwhile", async () => {
  const runtime = ManagedRuntime.make(storageLayer(folder));
  const workspace: Workspace = (effect) => runtime.runPromise(effect);
  try {
    const first = await cutOffJob(workspace, "first");
    const archived = await cutOffJob(workspace, "archived");
    const last = await cutOffJob(workspace, "last");
    await workspace(endWorkingRuns);
    const going = await workspace(goesOn);
    assert.deepEqual(
      going.map(({ application }) => application),
      [first, archived, last],
    );
    const steps: string[] = [];
    const runIfIdle = async ({ application }: AnyScope) => {
      steps.push(`starts ${String(application)}`);
      const run = await workspace(startRun(application, "codex"));
      if (application === first) await workspace(moveApplication(archived, "archived"));
      await workspace(endRun(run, "ended"));
      steps.push(`ends ${String(application)}`);
      return false;
    };
    const next: NextTurns = {
      workspace,
      folder,
      changed: () => undefined,
      playbooks: [],
      appLanguage: () => "en",
      // A turn the app starts by itself never stops the person's, so it asks for an idle tab.
      runTurn: () => Promise.reject(new Error("The turn did not wait for an idle tab")),
      runIfIdle,
    };
    const failures: unknown[] = [];
    const takeFailed = (error: unknown) => failures.push(error);
    const { goOnAfterRestart, kept, touched } = resumed(
      { options: { workspace, takeFailed, changed: () => undefined }, latestRun: new Map() },
      { next, stillCurrent: () => Object.assign(() => true, { unsent: () => true }) },
    );
    await goOnAfterRestart(going);
    assert.deepEqual(failures, []);
    assert.deepEqual(steps, [
      `starts ${String(first)}`,
      `ends ${String(first)}`,
      `starts ${String(last)}`,
      `ends ${String(last)}`,
    ]);
    assert.equal(touched(archived), false);
    await kept(archived, moveApplication(archived, "in_progress"));
    assert.equal(touched(archived), true);
  } finally {
    await runtime.dispose();
  }
});
