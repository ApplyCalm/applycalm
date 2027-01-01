// What a phone gets of an application whose form went out on Send it, read from a real workspace.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { handOff } from "@applycalm/core/fill";
import { noteHeld, noteHeldEnded, noteLetGo } from "@applycalm/core/held-forms";
import { endRun, startRun } from "@applycalm/core/runs";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { inWorkspace } from "./job-run-setup.ts";
import { phoneViewOf, viewOf } from "./phone-view.ts";

void test("a phone hears that a form may be out from Send it on, while its site answers", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const seen = async () => {
      const job = await phoneViewOf(workspace, await viewOf(workspace, application));
      return [job.waits, job.maybeSent];
    };
    const fill = await workspace(startRun(application, "codex"));
    await workspace(handOff(fill, { reason: "ready_to_submit", message: "Ready." }));
    await workspace(endRun(fill, "ended"));
    const site = "apply.orchard-lane.example";
    for (const form of ["never", "sent"]) await workspace(noteHeld(application, { form, site }));
    await workspace(noteLetGo(application, "never"));
    assert.deepEqual((await seen())[1], { site });
    // The page closed before that one could leave.
    await workspace(noteHeldEnded(application, { form: "never", sent: false }));
    assert.deepEqual((await seen())[1], undefined);
    await workspace(noteLetGo(application, "sent"));
    await workspace(noteHeldEnded(application, { form: "sent", sent: true }));
    assert.deepEqual(await seen(), ["ready", { site }]);
  }));
