// What a phone gets of an application whose posting closed, read from a real workspace. Made-up data
// only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { handOff } from "@applycalm/core/fill";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { endRun, startRun } from "@applycalm/core/runs";
import { noteMaybeSent } from "@applycalm/core/sent-forms";
import { moveApplication } from "@applycalm/core/tracking";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { inWorkspace } from "./job-run-setup.ts";
import { phoneViewOf, viewOf } from "./phone-view.ts";

void test("a phone asks about a form that left after its posting closed, though nothing else waits there", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const seen = async () => {
      const job = await phoneViewOf(workspace, await viewOf(workspace, application));
      return [job.waits, job.maybeSent];
    };
    const fill = await workspace(startRun(application, "codex"));
    await workspace(handOff(fill, { reason: "ready_to_submit", message: "Ready." }));
    await workspace(endRun(fill, "ended"));
    await workspace(keepPostingAnswer(application, "closed"));
    assert.deepEqual(await seen(), [null, undefined]);
    await workspace(noteMaybeSent(application, "jobs.example"));
    assert.deepEqual(await seen(), [null, { site: "jobs.example" }]);
    await workspace(moveApplication(application, "applied"));
    assert.deepEqual(await seen(), [null, undefined]);
  }));
