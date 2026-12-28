// The answer the person begins for several forms: their words go to the shared card and back to a
// form's own one, and never over what stands there. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  draftOf,
  hasFiles,
  ownWords,
  sharedDrafts,
} from "../../../src/renderer/turn/shared-drafts.ts";
import { answers } from "../../../src/renderer/workspace/answer-draft.ts";
import { boxes } from "../../../src/renderer/workspace/box-draft.ts";
import type { AskedQuestion } from "../../../src/shared/asked-questions.ts";

const ask = (application: string, draft = ""): AskedQuestion => ({
  application,
  number: 1,
  at: "2026-12-28T10:00:00.000Z",
  question: "What is your notice period?",
  draft,
  same: "notice",
});
const writes = (application: string, text: string) =>
  answers.change(`${application}/1`, () => ({ text, save: true }));

void test("words count as the person's once they differ from the agent's draft", () => {
  assert.equal(ownWords(ask("1", "One month")), undefined);
  writes("1", "One month ");
  assert.equal(ownWords(ask("1", "One month")), undefined);
  writes("1", "Two months");
  assert.equal(ownWords(ask("1", "One month")), "Two months");
});

void test("a form left alone with the question has the shared words, unless it has its own", () => {
  sharedDrafts.alone(ask("2"), { text: "Six weeks", save: true });
  assert.deepEqual(answers.get("2/1"), { text: "Six weeks", save: true });
  writes("3", "My own words");
  sharedDrafts.alone(ask("3"), { text: "Six weeks", save: false });
  assert.equal(ownWords(ask("3")), "My own words");
  sharedDrafts.alone(ask("4"), { text: undefined, save: true });
  assert.equal(answers.get("4/1"), undefined);
});

void test("an answer that was kept leaves no words behind", () => {
  writes("5", "Two weeks");
  sharedDrafts.answered([ask("5")]);
  assert.equal(ownWords(ask("5")), undefined);
});

void test("an answer with files is known by them", () => {
  assert.equal(hasFiles(ask("6")), false);
  const file = { kind: "txt", key: "a", name: "notes.txt", text: "Notes", size: 5 } as const;
  boxes.change("6/question/1", (box) => ({ ...box, pictures: [file] }));
  assert.equal(hasFiles(ask("6")), true);
});

void test("a tick and words that come one upon the other keep each other", () => {
  const seen = new Set(["7/1", "8/1"]);
  sharedDrafts.draft("notice", seen, { save: true });
  sharedDrafts.draft("notice", new Set(), { text: "Two weeks" });
  assert.deepEqual(draftOf("notice"), { text: "Two weeks", save: true, seen });
  sharedDrafts.drop("notice");
  assert.equal(draftOf("notice"), undefined);
});

void test("an answer brought from a form's own card has its words and its tick", () => {
  writes("7", "Three weeks");
  sharedDrafts.together(ask("7"), [ask("7"), ask("8")]);
  const { text, save } = draftOf("notice") ?? {};
  assert.deepEqual([text, save], ["Three weeks", true]);
  sharedDrafts.drop("notice");
});
