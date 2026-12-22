// A quit that comes once a turn is over (Next 94).
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { runsOf } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { quitRuns } from "../../src/main/job-cleanup.ts";
import { turnThenFit } from "../../src/main/job-next.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { nextTurnsOf } from "../../src/main/job-run.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { emptyServer, inWorkspace, setup, words } from "./job-run-setup.ts";

void test("a quit between a turn's end and its next step waits for that step", () =>
  inWorkspace(async (workspace, folder) => {
    const { options, application, link } = await setup(workspace, folder, () => fakeHarness([]));
    const runs = sharedRuns(options, readerManager(options.tab, options.changed));
    const starting = oneAtATime();
    const { next } = nextTurnsOf(runs, starting);
    const between = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const over: string[] = [];
    const held: Workspace = async (effect) => {
      between.resolve();
      await release.promise;
      return workspace(effect);
    };
    const scope = { application, link, turn: words(link), tools: emptyServer };
    const steps = turnThenFit({ ...next, workspace: held }, scope).then(() => over.push("steps"));
    await Promise.race([between.promise, steps]);
    assert.equal(runs.working.size, 0);
    const quit = quitRuns(runs, starting).then(() => over.push("quit"));
    await setImmediate();
    assert.deepEqual(over, []);
    release.resolve();
    await Promise.all([steps, quit]);
    assert.deepEqual(over, ["steps", "quit"]);
    assert.equal((await workspace(runsOf(application))).length, 1);
  }));
