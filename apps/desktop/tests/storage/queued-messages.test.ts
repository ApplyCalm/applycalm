// Follow-up messages queued while a job turn runs are delivered on consecutive follow-up turns.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Layer, ManagedRuntime } from "effect";
import { TestClock } from "effect/testing";
import { addApplication } from "@applycalm/core/applications";
import { keepMessage } from "@applycalm/core/messages";
import { endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { turnThenFit } from "../../src/main/job-next.ts";
import type { Workspace } from "../../src/main/workspace.ts";

async function inFolder<A>(body: (folder: string) => Promise<A>): Promise<A> {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-queue-"));
  try {
    return await body(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("multiple messages queued across consecutive job turns each trigger a follow-up turn", () =>
  inFolder(async (folder) => {
    const runtime = ManagedRuntime.make(Layer.merge(storageLayer(folder), TestClock.layer()));
    const workspace: Workspace = (effect) => runtime.runPromise(effect);
    const tick = () => runtime.runPromise(TestClock.adjust("1 second"));
    try {
      const id = await workspace(
        addApplication({
          company: null,
          roleTitle: null,
          location: null,
          sourceUrl: "https://orchard-lane.example/jobs/1",
          status: "in_progress",
        }),
      );
      const link = "https://orchard-lane.example/jobs/1";
      const tasks: string[] = [];
      const executeTurn = async (task: string) => {
        tasks.push(task);
        await tick();
        const runId = await workspace(startRun(id, "codex"));
        await tick();
        if (tasks.length === 1) await workspace(keepMessage(id, "First queued note"));
        if (tasks.length === 2) await workspace(keepMessage(id, "Second queued note"));
        await tick();
        await workspace(endRun(runId, "ended"));
        return true;
      };
      await turnThenFit(
        {
          workspace,
          folder,
          changed: () => undefined,
          playbooks: [],
          runTurn: (scope) => executeTurn(scope.turn.task),
          runIfIdle: (scope) => executeTurn(scope.turn.task),
        },
        {
          application: id,
          link,
          turn: jobTurn(link, { messages: [], newMessages: [] }),
        },
      );
      assert.equal(tasks.length, 3);
      assert.ok(tasks[1]?.includes("First queued note"));
      assert.ok(tasks[2]?.includes("Second queued note"));
    } finally {
      await runtime.dispose();
    }
  }));
