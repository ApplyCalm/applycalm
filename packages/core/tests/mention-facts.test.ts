// What the person mentions in a message (docs/T3_FEATURES.md §3): it stays with the words, and what
// it stands for is read again for each turn.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication } from "../src/applications.ts";
import { shownMessages } from "../src/attachments.ts";
import { mentionable, mentionFacts } from "../src/mention-facts.ts";
import { type Mention, Mentions, MENTIONS_MOST } from "../src/mentions.ts";
import type { PointedField } from "../src/message-fields.ts";
import { wordsToSteer } from "../src/message-steer.ts";
import { keepMessage, toldMessages } from "../src/messages.ts";
import { listEntries, updateEntry } from "../src/profile.ts";
import { answerQuestion, askQuestion } from "../src/questions.ts";
import { startRun } from "../src/runs.ts";
import { editSavedAnswer, listSavedAnswers, removeSavedAnswer } from "../src/saved-answers.ts";
import { approved, atTime, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const WORDS = "Say it as you did there.";
const START = "When could you start?";
const NOTICE = "What is your notice period?";
const WHY = "Why do you want to work here?";
const ORCHARD = {
  company: "Orchard Lane",
  roleTitle: "Support Engineer",
  location: null,
  sourceUrl: "https://jobs.example.com/orchard-lane/support",
  status: "in_progress" as const,
};
const CITY: PointedField = {
  question: "City",
  kind: "textbox",
  nth: 1,
  of: 1,
  page: "https://jobs.example.com/orchard-lane/apply",
};
const KESTREL = { title: "Frontend Engineer, Maps", org: "Kestrel Maps" };

/** An application with two answers, the first of them saved, and another to write in. */
async function two(folder: string) {
  const kestrel = await approved(folder);
  const fill = await atTime(folder, NOW, startRun(kestrel, "codex"));
  for (const question of [START, WHY]) await atTime(folder, NOW, askQuestion(fill, { question }));
  const answers = [
    { number: 1, text: "From 1 March", save: true },
    { number: 2, text: "For the maps.", save: false },
  ];
  for (const answer of answers) await atTime(folder, NOW, answerQuestion(kestrel, answer));
  const orchard = await atTime(folder, NOW + MINUTE, addApplication(ORCHARD));
  const mention: Mention = { kind: "application", id: kestrel, ...KESTREL };
  return { kestrel, orchard, mention };
}

const entryOf = async (folder: string) => {
  const [entry] = await inStore(folder, listEntries);
  if (entry === undefined) throw new Error("The profile has no entry.");
  const mention: Mention = { kind: "entry", id: entry.id, title: entry.title, org: entry.org };
  return { entry, mention };
};

void test("a message is told and shown with what it mentions, beside its fields", () =>
  inFolder(async (folder) => {
    const { orchard, mention } = await two(folder);
    const mentions = [mention];
    const fields = [CITY];
    await atTime(folder, NOW, keepMessage(orchard, { text: WORDS, mentions }));
    const sent = { text: WORDS, fields, mentions };
    const message = await atTime(folder, NOW, keepMessage(orchard, sent));
    const told = await inStore(folder, toldMessages(orchard));
    assert.deepEqual(told.mentioned, [
      { message: 1, words: WORDS, mentions },
      { message: 2, words: WORDS, mentions },
    ]);
    assert.deepEqual(told.pointed, [{ words: WORDS, fields }]);
    const [alone, both] = await inStore(folder, shownMessages(orchard));
    assert.deepEqual([alone?.mentions, alone?.fields], [mentions, undefined]);
    assert.deepEqual([both?.mentions, both?.fields], [mentions, fields]);
    // As one with files does, it waits for the next turn, which reads what it mentions.
    const of = { message, sentAt: iso(NOW) };
    assert.equal(await inStore(folder, wordsToSteer(orchard, of)), undefined);
  }));

void test("a message with fields alone is kept as earlier builds keep and read it", () =>
  inFolder(async (folder) => {
    const { orchard } = await two(folder);
    await inStore(folder, keepMessage(orchard, { text: WORDS, fields: [CITY], mentions: [] }));
    const rows = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* sql<{ fields: string }>`SELECT fields FROM messages`;
    });
    const [row] = await inStore(folder, rows);
    assert.equal(row?.fields, JSON.stringify([CITY]));
  }));

void test("an application's facts are its job and its saved answers as they are now", () =>
  inFolder(async (folder) => {
    const { orchard, kestrel, mention } = await two(folder);
    const facts = async () => {
      const found = await inStore(folder, mentionFacts(orchard, mention));
      return found?.kind === "application" ? found : assert.fail("It has no facts.");
    };
    const { application, savedAnswers } = await facts();
    assert.deepEqual(
      [application.id, application.company, application.roleTitle],
      [kestrel, KESTREL.org, KESTREL.title],
    );
    assert.deepEqual(savedAnswers, [{ question: START, answer: "From 1 March", language: "en" }]);
    const [saved] = await inStore(folder, listSavedAnswers);
    if (saved === undefined) throw new Error("No answer was saved.");
    await inStore(folder, editSavedAnswer(saved.id, "From 1 April"));
    assert.equal((await facts()).savedAnswers[0]?.answer, "From 1 April");
    await inStore(folder, removeSavedAnswer(saved.id));
    assert.deepEqual((await facts()).savedAnswers, []);
  }));

void test("an answer saved for a question the application never got answered is one of its facts", () =>
  inFolder(async (folder) => {
    const { orchard, kestrel, mention } = await two(folder);
    const asks = async (application: number) => {
      const run = await atTime(folder, NOW, startRun(application, "codex"));
      return atTime(folder, NOW, askQuestion(run, { question: NOTICE }));
    };
    await asks(kestrel);
    await asks(orchard);
    const answer = { number: 1, text: "4 weeks", save: true };
    await atTime(folder, NOW, answerQuestion(orchard, answer));
    const found = await inStore(folder, mentionFacts(orchard, mention));
    const answers = found?.kind === "application" ? found.savedAnswers : [];
    assert.deepEqual(
      answers.map(({ question }) => question).toSorted(),
      [NOTICE, START].toSorted(),
    );
  }));

void test("an entry's facts are the profile's now, and none once it has another name", () =>
  inFolder(async (folder) => {
    const { orchard } = await two(folder);
    const { entry, mention } = await entryOf(folder);
    const facts = () => inStore(folder, mentionFacts(orchard, mention));
    assert.deepEqual(await facts(), { kind: "entry", entry });
    const { id, ...fields } = entry;
    await inStore(folder, updateEntry(id, { ...fields, bullets: ["Drew one map"] }));
    const changed = await facts();
    assert.deepEqual(changed?.kind === "entry" ? changed.entry.bullets : [], ["Drew one map"]);
    await inStore(folder, updateEntry(id, { ...fields, org: "Another place" }));
    assert.equal(await facts(), undefined);
  }));

void test("a message may mention each entry and each other application with a job, not its own", () =>
  inFolder(async (folder) => {
    const { orchard, kestrel, mention } = await two(folder);
    await atTime(folder, NOW, addApplication({ ...ORCHARD, company: null, roleTitle: null }));
    const { entries, applications } = await inStore(folder, mentionable(orchard));
    assert.deepEqual(
      applications.map(({ id }) => id),
      [kestrel],
    );
    assert.deepEqual(entries, await inStore(folder, listEntries));
    assert.equal(await inStore(folder, mentionFacts(kestrel, mention)), undefined);
  }));

void test("a message holds at most five mentions, each with a number and two names", () => {
  const parse = Schema.decodeUnknownSync(Mentions);
  const one: Mention = { kind: "entry", id: 1, ...KESTREL };
  const many = (length: number) => Array.from({ length }, () => one);
  assert.equal(parse(many(MENTIONS_MOST)).length, MENTIONS_MOST);
  for (const wrong of [
    [],
    many(MENTIONS_MOST + 1),
    [{ ...one, id: 0 }],
    [{ ...one, kind: "person" }],
    [{ ...one, title: "x".repeat(201) }],
  ])
    assert.throws(() => parse(wrong));
});
