// The helpers the person asks beside the runs, next to those an agent asks (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import {
  endHelperRun,
  HelperNotFound,
  helperRunStatus,
  HelpersBusy,
  helpersOf,
  MAX_HELPERS_AT_WORK,
  startHelperRun,
  stopChildRuns,
} from "@applycalm/core/helpers";
import { endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";

const store = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder))));

function withFolder(body: (folder: string) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-helpers-beside-"));
  return body(folder).finally(() => rmSync(folder, { recursive: true, force: true }));
}

// Made-up data only (AGENTS.md, rule 8).
const APP = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/harbor-grid/staff-ui",
  status: "in_progress" as const,
};
const TASK = "Check the gaps.";

void test("an agent reads no helper the person asked under its run, and the person's stop reads no other", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "codex"));
    const own = await store(
      folder,
      startHelperRun(parent, { harness: "claude", task: TASK, by: "person" }),
    );
    const agents = await store(folder, startHelperRun(parent, { harness: "codex", task: TASK }));
    await store(folder, endHelperRun(own.id, "A private answer."));
    const heard = await store(folder, Effect.flip(helperRunStatus(parent, own.id)));
    assert.equal(heard instanceof HelperNotFound, true);
    const kept = await store(folder, helperRunStatus(parent, own.id, "person"));
    assert.equal(kept.result, "A private answer.");
    const other = await store(folder, Effect.flip(helperRunStatus(parent, agents.id, "person")));
    assert.equal(other instanceof HelperNotFound, true);
  }));

void test("a helper the person asked works beside the runs, and no turn's end stops it", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "codex"));
    const asked = { harness: "claude", task: TASK, by: "person" as const };
    await store(folder, startHelperRun(parent, asked));
    await store(folder, startHelperRun(parent, { harness: "codex", task: TASK }));
    assert.equal(await store(folder, stopChildRuns(parent, "stopped")), 1);
    await store(folder, endRun(parent, "ended"));
    // The agent's run is over, and the person can still ask.
    await store(folder, startHelperRun(parent, asked));
    assert.deepEqual(
      (await store(folder, helpersOf(application))).map(({ asker, state }) => [asker, state]),
      [
        ["person", "working"],
        ["agent", "turnEnded"],
        ["person", "working"],
      ],
    );
  }));

void test("five helpers of an application work at once, whoever asked them, and an ended one gives its place", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const other = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "codex"));
    const elsewhere = await store(folder, startRun(other, "codex"));
    const own = { harness: "claude", task: TASK, by: "person" as const };
    const agents = { harness: "codex", task: TASK };
    const first = await store(folder, startHelperRun(parent, own));
    await store(folder, startHelperRun(parent, own));
    for (let index = 2; index < MAX_HELPERS_AT_WORK; index += 1)
      await store(folder, startHelperRun(parent, agents));
    for (const input of [own, agents]) {
      const over = await store(folder, Effect.flip(startHelperRun(parent, input)));
      assert.equal(over instanceof HelpersBusy, true);
    }
    await store(folder, startHelperRun(elsewhere, agents));
    await store(folder, endHelperRun(first.id, "No gap."));
    await store(folder, startHelperRun(parent, agents));
  }));
