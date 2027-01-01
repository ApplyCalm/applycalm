// The helpers the person asks beside the runs, next to those an agent asks (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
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
import { Effect } from "effect";

import { inFolder } from "./folder.ts";
import { inStore } from "./test-store.ts";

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
  inFolder(async (folder) => {
    const application = await inStore(folder, addApplication(APP));
    const parent = await inStore(folder, startRun(application, "codex"));
    const own = await inStore(
      folder,
      startHelperRun(parent, { harness: "claude", task: TASK, by: "person" }),
    );
    const agents = await inStore(folder, startHelperRun(parent, { harness: "codex", task: TASK }));
    await inStore(folder, endHelperRun(own.id, "A private answer."));
    const heard = await inStore(folder, Effect.flip(helperRunStatus(parent, own.id)));
    assert.equal(heard instanceof HelperNotFound, true);
    const kept = await inStore(folder, helperRunStatus(parent, own.id, "person"));
    assert.equal(kept.result, "A private answer.");
    const other = await inStore(folder, Effect.flip(helperRunStatus(parent, agents.id, "person")));
    assert.equal(other instanceof HelperNotFound, true);
  }));

void test("a helper the person asked works beside the runs, and no turn's end stops it", () =>
  inFolder(async (folder) => {
    const application = await inStore(folder, addApplication(APP));
    const parent = await inStore(folder, startRun(application, "codex"));
    const asked = { harness: "claude", task: TASK, by: "person" as const };
    await inStore(folder, startHelperRun(parent, asked));
    await inStore(folder, startHelperRun(parent, { harness: "codex", task: TASK }));
    assert.equal(await inStore(folder, stopChildRuns(parent, "stopped")), 1);
    await inStore(folder, endRun(parent, "ended"));
    // The agent's run is over, and the person can still ask.
    await inStore(folder, startHelperRun(parent, asked));
    assert.deepEqual(
      (await inStore(folder, helpersOf(application))).map(({ asker, state }) => [asker, state]),
      [
        ["person", "working"],
        ["agent", "turnEnded"],
        ["person", "working"],
      ],
    );
  }));

void test("five helpers of an application work at once, whoever asked them, and an ended one gives its place", () =>
  inFolder(async (folder) => {
    const application = await inStore(folder, addApplication(APP));
    const other = await inStore(folder, addApplication(APP));
    const parent = await inStore(folder, startRun(application, "codex"));
    const elsewhere = await inStore(folder, startRun(other, "codex"));
    const own = { harness: "claude", task: TASK, by: "person" as const };
    const agents = { harness: "codex", task: TASK };
    const first = await inStore(folder, startHelperRun(parent, own));
    await inStore(folder, startHelperRun(parent, own));
    for (let index = 2; index < MAX_HELPERS_AT_WORK; index += 1)
      await inStore(folder, startHelperRun(parent, agents));
    for (const input of [own, agents]) {
      const over = await inStore(folder, Effect.flip(startHelperRun(parent, input)));
      assert.equal(over instanceof HelpersBusy, true);
    }
    await inStore(folder, startHelperRun(elsewhere, agents));
    await inStore(folder, endHelperRun(first.id, "No gap."));
    await inStore(folder, startHelperRun(parent, agents));
  }));
