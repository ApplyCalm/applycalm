import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { addApplication, type NewApplication, statusOf } from "../src/applications.ts";
import { deleteApplication } from "../src/delete.ts";
import { noteHeld, noteHeldEnded, noteLetGo, takeBackLetGo } from "../src/held-forms.ts";
import { askQuestion, answerQuestion } from "../src/questions.ts";
import { changeStatus, endRun, runsOf, startRun } from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import { inFolder, run } from "./folder.ts";
import { atTime, iso, MINUTE } from "./test-store.ts";

// Made-up data only (AGENTS.md, rule 8).
const ORCHARD: NewApplication = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/orchard-lane/frontend",
  status: "in_progress",
};
const SITE = "careers.orchard-lane.example";
const NOW = Date.UTC(2026, 11, 4, 11, 0);

void test("a held form and how it ended are noted on the application's last run, even one that has ended", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(ORCHARD));
    await atTime(folder, NOW, startRun(application, "codex"));
    const last = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + MINUTE, endRun(last, "ended"));
    const held = { form: "4f0c", site: SITE };
    await atTime(folder, NOW + 2 * MINUTE, noteHeld(application, held));
    await atTime(
      folder,
      NOW + 3 * MINUTE,
      noteHeldEnded(application, { form: "4f0c", sent: true }),
    );
    await atTime(
      folder,
      NOW + 4 * MINUTE,
      noteHeldEnded(application, { form: "9a1b", sent: false, noAnswer: true }),
    );
    const [first, second] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(first?.events, []);
    assert.deepEqual(second?.events, [
      { kind: "held", ...held, at: iso(NOW + 2 * MINUTE) },
      { kind: "heldEnded", form: "4f0c", sent: true, at: iso(NOW + 3 * MINUTE) },
      { kind: "heldEnded", form: "9a1b", sent: false, noAnswer: true, at: iso(NOW + 4 * MINUTE) },
    ]);
  }));

void test("a hold during a run precedes its stop even in the same millisecond", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(ORCHARD));
    const id = await atTime(folder, NOW, startRun(application, "codex"));
    const held = { form: "4f0c", site: SITE, at: iso(NOW), run: id, working: true };
    await atTime(folder, NOW, endRun(id, "failed", { kind: "ended", reason: "stopped" }));
    await atTime(folder, NOW + MINUTE, noteHeld(application, held));
    const [only] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(
      only?.events.map((event) => event.kind),
      ["held", "ended"],
    );
  }));

void test("clock changes never move a hold ahead of a question or a stop already seen", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(ORCHARD));
    const id = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(
      folder,
      NOW + 3 * MINUTE,
      askQuestion(id, { question: "Can you work in Lisbon?" }),
    );
    const held = { form: "4f0c", site: SITE, at: iso(NOW + MINUTE), run: id, working: true };
    await atTime(folder, NOW + MINUTE, noteHeld(application, held));
    await atTime(
      folder,
      NOW + 2 * MINUTE,
      endRun(id, "failed", { kind: "ended", reason: "stopped" }),
    );
    const idle = { ...held, form: "9a1b", working: false };
    await atTime(folder, NOW + MINUTE, noteHeld(application, idle));
    const [only] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(
      only?.events.map((event) => event.kind),
      ["question", "held", "ended", "held"],
    );
  }));

void test("turning back the clock keeps the hold on the current run and marks its question as waiting", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(ORCHARD));
    await atTime(folder, NOW, startRun(application, "codex"));
    const current = await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    await atTime(
      folder,
      NOW + 2 * MINUTE,
      askQuestion(current, { question: "Can you work in Lisbon?" }),
    );
    await atTime(folder, NOW + 2 * MINUTE, changeStatus(application, "in_progress"));
    const held = { form: "4f0c", site: SITE, at: iso(NOW + MINUTE) };
    await atTime(folder, NOW + MINUTE, noteHeld(application, { ...held, run: current }));
    const [first, second] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(first?.events, []);
    assert.deepEqual(second?.events.at(-1), { kind: "held", ...held });
    assert.equal(await run(storageLayer(folder), statusOf(application)), "needs_you");
  }));

void test("a late hold and end keep their original times and leave the newer run at work", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(ORCHARD));
    const runId = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, askQuestion(runId, { question: "Can you work in Lisbon?" }));
    await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 2 * MINUTE, changeStatus(application, "in_progress"));
    const held = { form: "4f0c", site: SITE, at: iso(NOW + MINUTE) };
    const end = { form: held.form, sent: false, at: iso(NOW + 3 * MINUTE) };
    await atTime(folder, NOW + 4 * MINUTE, noteHeld(application, { ...held, run: runId }));
    await atTime(folder, NOW + 5 * MINUTE, noteHeldEnded(application, end));
    const [first, second] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(first?.events.slice(-2), [
      { kind: "held", ...held },
      { kind: "heldEnded", ...end },
    ]);
    assert.deepEqual(second?.events, []);
    assert.equal(await run(storageLayer(folder), statusOf(application)), "in_progress");
  }));

void test("a form held after the last answer waits on the person, and one noted after it went does not", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(ORCHARD));
    const id = await atTime(folder, NOW, startRun(application, "codex"));
    const asked = { question: "Do you need a visa to work in Lisbon?" };
    const number = await atTime(folder, NOW, askQuestion(id, asked));
    const status = () => run(storageLayer(folder), statusOf(application));
    assert.equal(await status(), "needs_you");
    await atTime(
      folder,
      NOW + MINUTE,
      answerQuestion(application, { number, text: "No", save: false }),
    );
    assert.equal(await status(), "in_progress");
    await atTime(
      folder,
      NOW + 2 * MINUTE,
      noteHeld(application, { form: "4f0c", site: SITE }, undefined, false),
    );
    assert.equal(await status(), "in_progress");
    await atTime(folder, NOW + 3 * MINUTE, noteHeld(application, { form: "9a1b", site: SITE }));
    assert.equal(await status(), "needs_you");
  }));

void test("a let-go note taken back leaves the form held, on the run that noted it, as before the press", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(ORCHARD));
    await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW + MINUTE, noteHeld(application, { form: "4f0c", site: SITE }));
    await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 3 * MINUTE, noteLetGo(application, "4f0c"));
    await atTime(folder, NOW + 4 * MINUTE, takeBackLetGo(application, "4f0c", iso(NOW)));
    const [pressed] = await run(storageLayer(folder), runsOf(application));
    const at = iso(NOW + 3 * MINUTE);
    const held = { kind: "held", form: "4f0c", site: SITE, at: iso(NOW + MINUTE) };
    assert.deepEqual(
      pressed?.events,
      [held, { kind: "heldLetGo", form: "4f0c", at }],
      "another press was taken back",
    );
    await atTime(folder, NOW + 4 * MINUTE, takeBackLetGo(application, "4f0c", at));
    const [first, second] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual([first?.events, second?.events], [[held], []]);
  }));

void test("a newer form a tab holds takes the line of the form it replaced, whose note goes from any run", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(ORCHARD));
    await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW + MINUTE, noteHeld(application, { form: "4f0c", site: SITE }));
    await atTime(folder, NOW + 2 * MINUTE, startRun(application, "codex"));
    await atTime(
      folder,
      NOW + 3 * MINUTE,
      noteHeld(application, { form: "9a1b", site: SITE }, "4f0c"),
    );
    await atTime(
      folder,
      NOW + 4 * MINUTE,
      noteHeld(application, { form: "c3d4", site: SITE }, "9a1b"),
    );
    const [first, second] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(first?.events, []);
    assert.deepEqual(second?.events, [
      { kind: "held", form: "c3d4", site: SITE, at: iso(NOW + 4 * MINUTE) },
    ]);
  }));

void test("a newer form takes the line of one its tab held that ended unsent, its end included", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(ORCHARD));
    await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW + MINUTE, noteHeld(application, { form: "4f0c", site: SITE }));
    await atTime(
      folder,
      NOW + 2 * MINUTE,
      noteHeldEnded(application, { form: "4f0c", sent: false }),
    );
    await atTime(
      folder,
      NOW + 3 * MINUTE,
      noteHeld(application, { form: "9a1b", site: SITE }, "4f0c"),
    );
    const [only] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(only?.events, [
      { kind: "held", form: "9a1b", site: SITE, at: iso(NOW + 3 * MINUTE) },
    ]);
  }));

void test("a form that ends once its application was deleted is noted nowhere", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(ORCHARD));
    await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, noteHeld(application, { form: "4f0c", site: SITE }));
    const stays = await atTime(folder, NOW, addApplication(ORCHARD));
    await atTime(folder, NOW, startRun(stays, "codex"));
    const before = await atTime(folder, NOW, runsOf(stays));
    await atTime(folder, NOW, deleteApplication(folder, application, join(folder, "aside")));
    await atTime(folder, NOW, noteLetGo(application, "4f0c"));
    await atTime(folder, NOW, noteHeldEnded(application, { form: "4f0c", sent: true }));
    assert.deepEqual(await atTime(folder, NOW, runsOf(stays)), before);
    assert.deepEqual(await atTime(folder, NOW, runsOf(application)), []);
    // One that is there and has no run still says that something went wrong.
    const other = await atTime(folder, NOW, addApplication(ORCHARD));
    await assert.rejects(
      atTime(folder, NOW, noteHeld(other, { form: "9a1b", site: SITE })),
      /No run to note the held form on/,
    );
  }));
