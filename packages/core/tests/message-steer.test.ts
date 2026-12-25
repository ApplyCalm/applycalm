// A queued message sent into the run at work (docs/T3_FEATURES.md §3): its run has read it only
// once the agent shows it has the words, and until then the next turn still tells it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "../src/applications.ts";
import { keepPictures, shownMessages } from "../src/attachments.ts";
import { handOff } from "../src/fill.ts";
import { keepSteered, lastQueued, steeredInto, wordsToSteer } from "../src/message-steer.ts";
import { editMessage, keepMessage, queuedMessages, toldMessages } from "../src/messages.ts";
import { endRun, startRun } from "../src/runs.ts";
import { approved, atTime, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const LEAD = "Lead with the checkout work at Lumen Atlas.";
const SHORT = "Keep it short.";
const JOB = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel/frontend",
  status: "in_progress" as const,
};
/** An application with a run at work and `text` queued after the run began. */
const atWork = async (folder: string, text: string) => {
  const application = await atTime(folder, NOW, addApplication(JOB));
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  const message = await atTime(folder, NOW + 1, keepMessage(application, text));
  return { application, run, of: { message, sentAt: iso(NOW + 1) } };
};

void test("a message the run at work has read is queued no more, and is not new to the next turn", () =>
  inFolder(async (folder) => {
    const { application, run, of } = await atWork(folder, LEAD);
    assert.deepEqual(await inStore(folder, lastQueued(application, LEAD)), of);
    assert.equal(await inStore(folder, wordsToSteer(application, of)), LEAD);
    const read = { ...of, text: LEAD, run, said: 0, at: NOW + MINUTE };
    assert.equal(await inStore(folder, keepSteered(application, read)), true);
    assert.deepEqual(await inStore(folder, shownMessages(application)), [
      {
        text: LEAD,
        sentAt: of.sentAt,
        pictures: [],
        run,
        steered: { at: iso(NOW + MINUTE), words: 0, nth: 1 },
        editFrom: of.message,
      },
    ]);
    assert.equal(await inStore(folder, lastQueued(application, LEAD)), undefined);
    assert.equal(await inStore(folder, wordsToSteer(application, of)), undefined);
    assert.equal(await inStore(folder, keepSteered(application, read)), false);
    await atTime(folder, NOW + 2 * MINUTE, endRun(run, "ended"));
    assert.deepEqual((await inStore(folder, toldMessages(application))).newMessages, []);
  }));

void test("a run counts the messages that went into it while it worked, and none that waits", () =>
  inFolder(async (folder) => {
    const { application, run, of } = await atWork(folder, LEAD);
    assert.equal(await inStore(folder, steeredInto(run)), 0);
    const read = { ...of, text: LEAD, run, said: 0, at: NOW + MINUTE };
    await inStore(folder, keepSteered(application, read));
    await atTime(folder, NOW + 2 * MINUTE, keepMessage(application, SHORT));
    assert.equal(await inStore(folder, steeredInto(run)), 1);
  }));

void test("a message read after its run handed the tab over is new to the turn that answers it", () =>
  inFolder(async (folder) => {
    const { application, run, of } = await atWork(folder, LEAD);
    const before = { ...of, text: LEAD, run, said: 0, at: NOW + MINUTE };
    assert.equal(await inStore(folder, keepSteered(application, before)), true);
    const ready = { reason: "ready_to_submit", message: "Read it, then submit." } as const;
    await atTime(folder, NOW + 2 * MINUTE, handOff(run, ready));
    const message = await atTime(folder, NOW + 3 * MINUTE, keepMessage(application, SHORT));
    const after = {
      message,
      sentAt: iso(NOW + 3 * MINUTE),
      text: SHORT,
      run,
      said: 0,
      at: NOW + 4 * MINUTE,
    };
    assert.equal(await inStore(folder, keepSteered(application, after)), true);
    await atTime(folder, NOW + 5 * MINUTE, endRun(run, "ended"));
    const told = async () => (await inStore(folder, toldMessages(application))).newMessages;
    assert.deepEqual(await told(), [SHORT]);
    const next = await atTime(folder, NOW + 6 * MINUTE, startRun(application, "codex"));
    assert.deepEqual(await told(), [SHORT]);
    await atTime(folder, NOW + 7 * MINUTE, endRun(next, "ended"));
    assert.deepEqual(await told(), []);
  }));

void test("a message whose words changed on the way stays queued with its new words", () =>
  inFolder(async (folder) => {
    const { application, run, of } = await atWork(folder, LEAD);
    await inStore(folder, editMessage(application, { ...of, text: SHORT }));
    const read = { ...of, text: LEAD, run, said: 0, at: NOW + MINUTE };
    assert.equal(await inStore(folder, keepSteered(application, read)), false);
    assert.deepEqual(await inStore(folder, queuedMessages(application)), [of.message]);
    assert.deepEqual((await inStore(folder, toldMessages(application))).newMessages, [SHORT]);
  }));

void test("a message another application or another time names, or one with files, has no words to send", () =>
  inFolder(async (folder) => {
    const { application, of } = await atWork(folder, LEAD);
    const other = await atTime(folder, NOW, addApplication(JOB));
    assert.equal(await inStore(folder, wordsToSteer(other, of)), undefined);
    const later = { ...of, sentAt: iso(NOW + MINUTE) };
    assert.equal(await inStore(folder, wordsToSteer(application, later)), undefined);
    const ready = await approved(folder);
    const bytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    const keeping = keepPictures(folder, ready, SHORT, [{ name: "form.png", bytes }]);
    const id = await atTime(folder, NOW, keeping);
    const pictured = { message: id, sentAt: iso(NOW) };
    assert.deepEqual(await inStore(folder, lastQueued(ready, SHORT)), pictured);
    assert.equal(await inStore(folder, wordsToSteer(ready, pictured)), undefined);
  }));
