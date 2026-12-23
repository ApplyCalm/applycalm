// The fields of a page the person pointed at for a message (docs/T3_FEATURES.md §3): they stay with
// its words through the queue, a turn, a clear and a removal, and never hold a value.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { addApplication } from "../src/applications.ts";
import { keepPictures, removeMessage, shownMessages } from "../src/attachments.ts";
import { clearWords } from "../src/message-clear.ts";
import { FIELDS_MOST, type PointedField, PointedFields } from "../src/message-fields.ts";
import { wordsToSteer } from "../src/message-steer.ts";
import {
  editMessage,
  giveBackMessages,
  keepMessage,
  takeMessages,
  toldMessages,
} from "../src/messages.ts";
import { endRun, startRun } from "../src/runs.ts";
import { atTime, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const WRONG = "This should say Berlin.";
const JOB = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel/frontend",
  status: "in_progress" as const,
};
const page = "https://jobs.example.com/kestrel/apply";
const CITY: PointedField = {
  question: "City",
  kind: "textbox",
  over: "About you",
  nth: 1,
  of: 1,
  page,
};
const YES: PointedField = {
  question: "Yes",
  kind: "radio",
  group: "May you work in Portugal?",
  nth: 1,
  of: 2,
  page,
};

const started = (folder: string) => atTime(folder, NOW, addApplication(JOB));

void test("a message is told and shown with the fields the person pointed at", () =>
  inFolder(async (folder) => {
    const application = await started(folder);
    await atTime(folder, NOW + 1, keepMessage(application, "Keep it short."));
    const fields = [CITY, YES];
    const message = await atTime(
      folder,
      NOW + 2,
      keepMessage(application, { text: WRONG, fields }),
    );
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: ["Keep it short.", WRONG],
      newMessages: ["Keep it short.", WRONG],
      pointed: [{ words: WRONG, fields }],
    });
    assert.deepEqual((await inStore(folder, shownMessages(application)))[1], {
      text: WRONG,
      sentAt: iso(NOW + 2),
      fields,
      pictures: [],
      queued: message,
    });
  }));

void test("a turn that takes the message takes its fields, and a give-back keeps them", () =>
  inFolder(async (folder) => {
    const application = await started(folder);
    await atTime(folder, NOW, keepMessage(application, { text: WRONG, fields: [CITY] }));
    const run = await atTime(folder, NOW + 1, startRun(application, "codex"));
    const pointed = [{ words: WRONG, fields: [CITY] }];
    assert.deepEqual((await inStore(folder, takeMessages(application))).pointed, pointed);
    await inStore(folder, giveBackMessages(run));
    await atTime(folder, NOW + 2, endRun(run, "ended"));
    assert.deepEqual((await inStore(folder, toldMessages(application))).pointed, pointed);
  }));

void test("a message with fields waits for the next turn, as one with files does", () =>
  inFolder(async (folder) => {
    const application = await started(folder);
    const fields = [CITY];
    const message = await atTime(folder, NOW, keepMessage(application, { text: WRONG, fields }));
    const of = { message, sentAt: iso(NOW) };
    assert.equal(await inStore(folder, wordsToSteer(application, of)), undefined);
    const change = { ...of, text: "Make it Berlin." };
    assert.equal(await inStore(folder, editMessage(application, change)), true);
    assert.deepEqual((await inStore(folder, toldMessages(application))).pointed, [
      { words: "Make it Berlin.", fields },
    ]);
  }));

void test("fields go with a message that has files too", () =>
  inFolder(async (folder) => {
    const application = await started(folder);
    await inStore(folder, keepPictures(folder, application, { text: WRONG, fields: [CITY] }, []));
    assert.deepEqual((await inStore(folder, shownMessages(application)))[0]?.fields, [CITY]);
  }));

void test("a clear keeps the fields from later turns, and a removal takes them", () =>
  inFolder(async (folder) => {
    const application = await started(folder);
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW + 1, keepMessage(application, { text: WRONG, fields: [CITY] }));
    await inStore(folder, takeMessages(application));
    await atTime(folder, NOW + MINUTE, endRun(run, "ended"));
    await atTime(folder, NOW + 2 * MINUTE, clearWords(application));
    assert.deepEqual(await inStore(folder, toldMessages(application)), {
      messages: [],
      newMessages: [],
    });
    const at = NOW + 3 * MINUTE;
    const message = await atTime(
      folder,
      at,
      keepMessage(application, { text: WRONG, fields: [YES] }),
    );
    const of = { message, sentAt: iso(at) };
    assert.equal(await inStore(folder, removeMessage(folder, application, of)), true);
    assert.equal((await inStore(folder, shownMessages(application))).length, 1);
  }));

void test("a field has a question, a kind and a place, and nothing it holds", () => {
  const parse = Schema.decodeUnknownSync(PointedFields);
  assert.deepEqual(parse([{ ...CITY, value: "Lisbon" }]), [CITY]);
  assert.throws(() => parse([]));
  assert.throws(() => parse([{ ...CITY, kind: "password" }]));
  assert.throws(() => parse([{ ...CITY, question: "w".repeat(401) }]));
  assert.throws(() => parse(Array.from({ length: FIELDS_MOST + 1 }, () => CITY)));
});
