// The person's /clear (docs/T3_FEATURES.md §3): no later turn is told what was said before it, and
// the feed, the answers, the confirmed site and the CV keep all they held.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { addApplication, ApplicationNotFound } from "../src/applications.ts";
import { answerWithFiles, keepPictures, shownMessages, toldAfterSite } from "../src/attachments.ts";
import { noteHeld } from "../src/held-forms.ts";
import { buildHandoverBrief } from "../src/helpers.ts";
import { canClear, clearsOf, clearWords } from "../src/message-clear.ts";
import {
  giveBackMessages,
  keepMessage,
  messagesOf,
  startFromWords,
  takeMessages,
  toldMessages,
} from "../src/messages.ts";
import { answerQuestion, askQuestion } from "../src/questions.ts";
import { addRunEvent, confirmedHosts, endRun, runsOf, startRun } from "../src/runs.ts";
import { approved, atTime, failure, HOST, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const LEAD = "Lead with the checkout work at Lumen Atlas.";
const SHORT = "Keep it short.";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JOB = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel/frontend",
  status: "in_progress" as const,
};

/** A turn at `at` that takes what is queued, and ends well. */
const turn = async (folder: string, application: number, at: number) => {
  const run = await atTime(folder, at, startRun(application, "codex"));
  await atTime(folder, at, takeMessages(application));
  await atTime(folder, at, endRun(run, "ended"));
  return run;
};

void test("a turn after the clear is told only what was said after it, and the feed keeps it all", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    await atTime(folder, NOW, keepMessage(application, LEAD));
    await turn(folder, application, NOW + MINUTE);
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, clearWords(application)), true);
    await atTime(folder, NOW + 3 * MINUTE, keepMessage(application, SHORT));
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [SHORT],
      newMessages: [SHORT],
    });
    assert.deepEqual(await inStore(folder, clearsOf(application)), [iso(NOW + 2 * MINUTE)]);
    const shown = await inStore(folder, shownMessages(application));
    assert.deepEqual(
      shown.map(({ text }) => text),
      [LEAD, SHORT],
    );
  }));

void test("a message a stopped turn read is told to no turn once the person cleared it", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    await atTime(folder, NOW, keepMessage(application, LEAD));
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, takeMessages(application));
    // The turn is at work as the person clears, and it stops after.
    await atTime(folder, NOW + MINUTE, clearWords(application));
    await atTime(
      folder,
      NOW + 2 * MINUTE,
      endRun(run, "ended", { kind: "ended", reason: "stopped" }),
    );
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [],
      newMessages: [],
    });
  }));

void test("a queued message stands after the clear, so the next turn is told it", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    await atTime(folder, NOW, keepMessage(application, LEAD));
    await turn(folder, application, NOW);
    await atTime(folder, NOW + MINUTE, keepMessage(application, SHORT));
    await atTime(folder, NOW + 2 * MINUTE, clearWords(application));
    const next = await atTime(folder, NOW + 3 * MINUTE, startRun(application, "codex"));
    const told = { messages: [SHORT], newMessages: [SHORT] };
    assert.deepEqual(await atTime(folder, NOW + 3 * MINUTE, takeMessages(application)), told);
    // The agent never heard its task, so what it took is queued again, and cleared by nothing.
    await atTime(folder, NOW + 4 * MINUTE, clearWords(application));
    await atTime(folder, NOW + 4 * MINUTE, giveBackMessages(next));
    assert.deepEqual(await inStore(folder, toldMessages(application)), told);
  }));

void test("there is something to clear once words were read or the agent wrote, and not twice", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(JOB));
    const can = () => inStore(folder, canClear(application));
    assert.equal(await can(), false);
    assert.equal(await atTime(folder, NOW, clearWords(application)), false);
    assert.deepEqual(await inStore(folder, clearsOf(application)), []);
    // A queued message is not said yet.
    await atTime(folder, NOW, keepMessage(application, LEAD));
    assert.equal(await can(), false);
    await turn(folder, application, NOW);
    assert.equal(await can(), true);
    assert.equal(await atTime(folder, NOW + MINUTE, clearWords(application)), true);
    assert.equal(await can(), false);
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, clearWords(application)), false);
    assert.deepEqual(await inStore(folder, clearsOf(application)), [iso(NOW + MINUTE)]);
    // Words of the agent's alone are something said too.
    const run = await atTime(folder, NOW + 3 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 3 * MINUTE, addRunEvent(run, { kind: "agent", text: "Done." }));
    assert.equal(await can(), true);
    assert.equal(await atTime(folder, NOW + 4 * MINUTE, clearWords(application)), true);
    assert.deepEqual(await inStore(folder, clearsOf(application)), [
      iso(NOW + MINUTE),
      iso(NOW + 4 * MINUTE),
    ]);
  }));

void test("a clear stays with its application, and one that does not exist has none", () =>
  inFolder(async (folder) => {
    const first = await atTime(folder, NOW, addApplication(JOB));
    const second = await atTime(folder, NOW, addApplication(JOB));
    for (const application of [first, second]) {
      await atTime(folder, NOW, keepMessage(application, LEAD));
      await turn(folder, application, NOW);
    }
    await atTime(folder, NOW + MINUTE, clearWords(first));
    assert.deepEqual((await inStore(folder, toldMessages(second))).messages, [LEAD]);
    assert.deepEqual(await inStore(folder, clearsOf(second)), []);
    assert.deepEqual(await failure(folder, clearWords(7)), new ApplicationNotFound({ id: 7 }));
  }));

const file = (name: string) => [{ name, bytes: PNG }];

void test("the files of a cleared message go to no later turn, and those of an answer still do", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW, keepPictures(folder, application, LEAD, file("before.png")));
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, takeMessages(application));
    const number = await atTime(folder, NOW, askQuestion(run, { question: "Which garden?" }));
    const words = { number, text: "The one in the picture.", save: false };
    await atTime(folder, NOW, answerWithFiles(folder, application, words, file("garden.png")));
    await atTime(folder, NOW, endRun(run, "ended"));
    await atTime(folder, NOW + MINUTE, clearWords(application));
    await atTime(folder, NOW + 2 * MINUTE, keepPictures(folder, application, SHORT, file("a.png")));
    await atTime(folder, NOW + 3 * MINUTE, startRun(application, "codex"));
    const told = await atTime(folder, NOW + 3 * MINUTE, toldAfterSite(folder, application));
    assert.deepEqual(
      told.pictures.map(({ name }) => name),
      ["a.png", "garden.png"],
    );
    assert.deepEqual(told.messages, [SHORT]);
  }));

void test("what the person confirmed, answered and approved outlives the clear, and so does a held form", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await atTime(folder, NOW, keepMessage(application, LEAD));
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, takeMessages(application));
    const number = await atTime(folder, NOW, askQuestion(run, { question: "Earliest start?" }));
    await atTime(
      folder,
      NOW,
      answerQuestion(application, { number, text: "Next month", save: false }),
    );
    await atTime(folder, NOW, askQuestion(run, { question: "Need relocation?" }));
    await atTime(folder, NOW, addRunEvent(run, { kind: "agent", text: "I led with it." }));
    await atTime(folder, NOW, endRun(run, "ended"));
    await atTime(folder, NOW, noteHeld(application, { form: "4f0c", site: HOST }));
    const before = await inStore(folder, buildHandoverBrief(application));
    const events = await inStore(folder, runsOf(application));
    assert.deepEqual(
      before.recentMessages.map(({ text }) => text),
      [LEAD, "Its careers page.", "I led with it."],
    );
    await atTime(folder, NOW + MINUTE, clearWords(application));
    await atTime(folder, NOW + 2 * MINUTE, keepMessage(application, SHORT));
    assert.deepEqual(await inStore(folder, buildHandoverBrief(application)), {
      ...before,
      recentMessages: [{ who: "user", text: SHORT }],
    });
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), [HOST]);
    assert.deepEqual(await inStore(folder, runsOf(application)), events);
  }));

void test("the words a search starts from stay its own after a clear", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, startFromWords("Kestrel Maps, frontend"));
    assert.equal(await atTime(folder, NOW + MINUTE, clearWords(application)), true);
    const kept = await inStore(
      folder,
      Effect.map(messagesOf(application), ([first]) => first),
    );
    assert.equal(kept?.text, "Kestrel Maps, frontend");
  }));
