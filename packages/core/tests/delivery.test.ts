// The steps that bring an application to its employer, asked together with whether another for the
// job was sent (T3_FEATURES row 42). Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { statusOf } from "../src/applications.ts";
import { letGoAlone, startUnlessHeld } from "../src/delivery.ts";
import { noteHeld } from "../src/held-forms.ts";
import { endWorkingRuns } from "../src/resume.ts";
import { runsOf, startRun } from "../src/runs.ts";
import { moveApplication } from "../src/tracking.ts";
import { joinLine, startWaiting, waitingLine } from "../src/waiting-line.ts";
import { atTime, fork, HOST, inStore, kinds, NOW, tailored } from "./family.ts";
import { inFolder } from "./folder.ts";

void test("a form is let go only while no other application for the job was sent", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await fork(folder, id);
    const at = new Date(NOW).toISOString();
    for (const form of ["a", "b"]) await atTime(folder, NOW, noteHeld(id, { form, site: HOST }));
    assert.equal(await atTime(folder, NOW, letGoAlone(id, "a", at)), true);
    await atTime(folder, NOW, moveApplication(made, "applied"));
    assert.equal(await atTime(folder, NOW, letGoAlone(id, "b", at)), false);
    assert.equal((await kinds(folder, id)).filter((kind) => kind === "heldLetGo").length, 1);
  }));

void test("a form let go in a tab the person opened leaves the agent's tab to the run at work", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const at = new Date(NOW).toISOString();
    const run = await atTime(folder, NOW, startRun(id, "codex"));
    const tabOf = async () => {
      await inStore(folder, endWorkingRuns);
      const ended = (await inStore(folder, runsOf(id)))
        .find((one) => one.id === run)
        ?.events.at(-1);
      return ended?.kind === "ended" ? ended.cutOff : undefined;
    };
    await atTime(folder, NOW, noteHeld(id, { form: "a", site: HOST }));
    assert.equal(await atTime(folder, NOW, letGoAlone(id, "a", at, true)), true);
    assert.equal(await tabOf(), "agent");
  }));

void test("a turn that delivers begins, or leaves the line for the person once another was sent", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await fork(folder, id);
    await atTime(folder, NOW, joinLine(id, {}));
    await atTime(folder, NOW, moveApplication(made, "applied"));
    const before = (await inStore(folder, runsOf(id))).length;
    const starts = startUnlessHeld(id, startWaiting(id, "codex"));
    assert.equal(await atTime(folder, NOW, starts), undefined);
    assert.deepEqual(await inStore(folder, waitingLine), []);
    assert.equal(await inStore(folder, statusOf(id)), "needs_you");
    assert.equal((await inStore(folder, runsOf(id))).length, before);
    // Its person moves the other back to work, as it was not sent, and the turn begins.
    await atTime(folder, NOW, moveApplication(made, "needs_you"));
    const run = await atTime(folder, NOW, startUnlessHeld(id, startRun(id, "codex")));
    assert.equal((await inStore(folder, runsOf(id))).at(-1)?.id, run);
  }));
