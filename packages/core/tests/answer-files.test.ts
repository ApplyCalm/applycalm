// The files the person attaches to an answer on a question card: kept with the answer or not at
// all, and read by the next turn as a message's are.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { shownAnswerFiles } from "../src/answer-files.ts";
import { applicationFolder } from "../src/applications.ts";
import {
  answerWithFiles,
  keepPictures,
  PictureRefused,
  type SentAttachment,
  shownDocument,
  shownMessages,
  shownPicture,
  toldAfterSite,
} from "../src/attachments.ts";
import { PICTURES_MAX } from "../src/picture-kind.ts";
import {
  askQuestion,
  givenAnswers,
  toldAnswers,
  QuestionAnswered,
  savedAnswers,
  YesOrNoOnly,
} from "../src/questions.ts";
import { listConfirmedSites, revokeConfirmedSite, startRun } from "../src/runs.ts";
import { keepAnswersFile } from "../src/tracking.ts";
import { approved, atTime, failure, inStore, lastEvents, NOW, status } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const WHY = "Why do you want to work here?";
const START = "When can you start?";
const ANSWER = "I like maps couriers can read. The picture shows one I drew.";
const png = () => {
  const bytes = new Uint8Array(64);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return bytes;
};
const PICTURE = { name: "map.png", bytes: png() };
const NOTES = { name: "notes.pdf", size: 900, text: "Notes on the courier map." };
const FILES: readonly SentAttachment[] = [PICTURE, NOTES];

/** An application whose fill asked WHY as question 1 and START as question 2. */
const asking = async (folder: string) => {
  const application = await approved(folder);
  const fill = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, askQuestion(fill, { question: WHY }));
  await atTime(folder, NOW, askQuestion(fill, { question: START }));
  return application;
};
const filesIn = (folder: string, application: number) => {
  const dir = join(folder, "attachments", String(application));
  return existsSync(dir) ? readdirSync(dir).toSorted() : [];
};
const given = (number: number, text = ANSWER, save = false) => ({ number, text, save });

void test("an answer is kept with its files, and the next turn is told both", () =>
  inFolder(async (folder) => {
    const application = await asking(folder);
    const sketch = { name: "sketch.png", bytes: Uint8Array.of(...png(), 1) };
    await atTime(folder, NOW, keepPictures(folder, application, "See this.", [sketch]));
    await atTime(folder, NOW, answerWithFiles(folder, application, given(1), FILES));
    assert.deepEqual(filesIn(folder, application), ["1.png", "1000000001.png", "1000000002.txt"]);
    assert.deepEqual(await inStore(folder, toldAnswers(application)), [
      { question: WHY, answer: ANSWER, files: ["map.png", "notes.pdf"] },
    ]);
    const told = await inStore(folder, toldAfterSite(folder, application));
    assert.deepEqual(told.messages, ["See this."]);
    assert.deepEqual(told.pictures, [
      { ...sketch, kind: "png" },
      { ...PICTURE, kind: "png" },
    ]);
    assert.deepEqual(told.documents, [{ name: NOTES.name, text: NOTES.text }]);
  }));

void test("the card names an answer's files, which the person may open, and no message has them", () =>
  inFolder(async (folder) => {
    const application = await asking(folder);
    const other = await approved(folder);
    await atTime(folder, NOW, keepPictures(folder, application, "See this.", []));
    await atTime(folder, NOW, answerWithFiles(folder, application, given(2, "May"), [NOTES]));
    await atTime(folder, NOW, answerWithFiles(folder, application, given(1), [PICTURE]));
    assert.deepEqual(await inStore(folder, shownAnswerFiles(application)), [
      {
        question: 2,
        pictures: [],
        documents: [{ id: 1_000_000_001, name: "notes.pdf", size: 900 }],
      },
      { question: 1, pictures: [{ id: 1_000_000_002, name: "map.png" }] },
    ]);
    const [message] = await inStore(folder, shownMessages(application));
    assert.deepEqual(message?.pictures, []);
    assert.equal(
      await inStore(folder, shownDocument(folder, application, 1_000_000_001)),
      NOTES.text,
    );
    assert.equal(
      (await inStore(folder, shownPicture(folder, application, 1_000_000_002)))?.kind,
      "png",
    );
    assert.equal(await inStore(folder, shownDocument(folder, other, 1_000_000_001)), null);
    assert.equal(await inStore(folder, shownPicture(folder, other, 1_000_000_002)), null);
    assert.deepEqual(await inStore(folder, shownAnswerFiles(other)), []);
  }));

void test("an answer whose file is refused is kept in no part, and its question still waits", () =>
  inFolder(async (folder) => {
    const application = await asking(folder);
    const events = await lastEvents(folder, application, 2);
    const wrong = [PICTURE, { name: "map.svg", bytes: new TextEncoder().encode("<svg/>") }];
    assert.deepEqual(
      await failure(folder, answerWithFiles(folder, application, given(1, ANSWER, true), wrong)),
      new PictureRefused({ reason: "kind", picture: "map.svg" }),
    );
    assert.deepEqual(await inStore(folder, givenAnswers(application)), []);
    assert.deepEqual(await inStore(folder, savedAnswers), []);
    assert.deepEqual(await lastEvents(folder, application, 2), events);
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.deepEqual(filesIn(folder, application), []);
  }));

void test("an answer the card cannot take keeps none of its files", () =>
  inFolder(async (folder) => {
    const application = await asking(folder);
    await atTime(folder, NOW, answerWithFiles(folder, application, given(1), [PICTURE]));
    assert.deepEqual(
      await failure(folder, answerWithFiles(folder, application, given(1, "Again"), FILES)),
      new QuestionAnswered({ number: 1 }),
    );
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, askQuestion(fill, { question: "Do you have a licence?" }, true));
    assert.deepEqual(
      await failure(folder, answerWithFiles(folder, application, given(3), FILES)),
      new YesOrNoOnly({ number: 3 }),
    );
    assert.deepEqual(filesIn(folder, application), ["1000000001.png"]);
  }));

void test("an application's messages and answers share the room for its files", () =>
  inFolder(async (folder) => {
    const application = await asking(folder);
    const most = Array.from({ length: PICTURES_MAX - 1 }, () => PICTURE);
    await atTime(folder, NOW, keepPictures(folder, application, "See these.", most));
    assert.deepEqual(
      await failure(folder, answerWithFiles(folder, application, given(1), FILES)),
      new PictureRefused({ reason: "count" }),
    );
    await atTime(folder, NOW, answerWithFiles(folder, application, given(1), [PICTURE]));
    assert.deepEqual(
      await failure(folder, keepPictures(folder, application, "One more.", [PICTURE])),
      new PictureRefused({ reason: "count" }),
    );
  }));

void test("an answer takes files only while its site is confirmed, and one without files always", () =>
  inFolder(async (folder) => {
    const application = await asking(folder);
    const [site] = await inStore(folder, listConfirmedSites);
    assert.ok(site !== undefined);
    await inStore(folder, revokeConfirmedSite(site.id));
    assert.deepEqual(
      await failure(folder, answerWithFiles(folder, application, given(1), [PICTURE])),
      new PictureRefused({ reason: "early" }),
    );
    await atTime(folder, NOW, answerWithFiles(folder, application, given(1), []));
    assert.deepEqual(await inStore(folder, givenAnswers(application)), [
      { question: WHY, answer: ANSWER },
    ]);
  }));

void test("a saved answer and answers.json, which the agent may upload, name no file", () =>
  inFolder(async (folder) => {
    const application = await asking(folder);
    await atTime(folder, NOW, answerWithFiles(folder, application, given(1, ANSWER, true), FILES));
    const [saved] = await inStore(folder, savedAnswers);
    assert.deepEqual(saved && { ...saved, id: 1 }, {
      id: 1,
      question: WHY,
      answer: ANSWER,
      language: "en",
    });
    await inStore(folder, keepAnswersFile(folder, application));
    const own = await inStore(folder, applicationFolder(application));
    assert.ok(own !== null);
    assert.deepEqual(JSON.parse(readFileSync(join(folder, own, "answers.json"), "utf8")), [
      { question: WHY, answer: ANSWER },
    ]);
  }));
