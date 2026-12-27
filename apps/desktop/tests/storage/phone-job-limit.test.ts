// What a phone hears of a run that ended at its AI account's usage limit. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { endRun, startRun } from "@applycalm/core/runs";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { inWorkspace } from "./job-run-setup.ts";
import { phoneViewOf, viewOf } from "./phone-view.ts";

void test("a phone hears when a usage limit resets, where the agent said it", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const resetsAt = "2026-12-28T06:00:00.000Z";
    for (const reset of [{ resetsAt }, {}]) {
      const fill = await workspace(startRun(application, "codex"));
      await workspace(endRun(fill, "failed", { kind: "ended", reason: "usageLimit", ...reset }));
      const { ended } = await phoneViewOf(workspace, await viewOf(workspace, application));
      assert.deepEqual(ended, { reason: "usageLimit", ...reset });
    }
  }));
