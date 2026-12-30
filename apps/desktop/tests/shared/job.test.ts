// The person's answer on a question card as the main process takes it, and the question's event as
// the page takes it (Question 79): words, or a Yes or No on a held question.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { FeedEventSchema, JobRunSchema, QuestionAnswerSchema } from "../../src/shared/job.ts";

// Made-up data only (AGENTS.md, rule 8).
const answer = Schema.decodeUnknownSync(QuestionAnswerSchema);
const event = Schema.decodeUnknownSync(FeedEventSchema);

void test("a blank decision reaches the app without words or a request to save", () => {
  const blank = { application: "3", number: 2, blank: true };
  assert.deepEqual(answer(blank), blank);
  assert.deepEqual(answer({ ...blank, save: true, text: "Do not send this" }), blank);
  assert.throws(() => answer({ ...blank, blank: false }));
  assert.throws(() => answer({ ...blank, number: 0 }));
  const at = "2026-12-31T01:00:00.000Z";
  const asked = {
    kind: "question",
    number: 2,
    question: "Status?",
    draft: "",
    saveable: true,
    optionalDemographic: true,
    at,
  };
  const kept = { kind: "answer", number: 2, blank: true, saved: false, at };
  assert.deepEqual(event(asked), asked);
  assert.deepEqual(event(kept), kept);
  assert.throws(() => event({ ...kept, saved: true }));
});

void test("an answer is the person's words or a Yes or No", () => {
  const words = { application: "3", number: 1, text: "From 1 March", save: false };
  const choice = { application: "3", number: 2, choice: "no", save: true };
  assert.deepEqual(answer(words), words);
  assert.deepEqual(answer(choice), choice);
  // Both at once read as words, which storage refuses on a held question (YesOrNoOnly).
  assert.deepEqual(answer({ ...words, choice: "yes" }), words);
  for (const wrong of [
    { application: "3", number: 2, choice: "maybe", save: false },
    { application: "3", number: 2, save: false },
    { application: "3", number: 1, text: "", save: false },
  ])
    assert.throws(() => answer(wrong));
});

void test("a held question's event keeps its yesNo on the way to the page", () => {
  const held = {
    kind: "question",
    number: 1,
    question: "Do you have a bank account in the UK?",
    draft: "",
    saveable: true,
    yesNo: true,
    options: ["Yes", "No"],
    at: "2026-12-13T09:00:00.000Z",
  };
  assert.deepEqual(event(held), held);
});

void test("a run's count of the events this build can't show reaches the page", () => {
  const run = {
    id: 4,
    state: "ended",
    startedAt: "2026-12-20T09:30:00.000Z",
    endedAt: "2026-12-20T09:31:00.000Z",
    events: [],
    hidden: 2,
  };
  assert.deepEqual(Schema.decodeUnknownSync(JobRunSchema)(run), run);
});

void test("an end a newer build saved, for a reason this build doesn't know, reaches the page as saved", () => {
  const later = {
    kind: "ended",
    reason: "laterReason",
    said: "Codex stopped.",
    at: "2026-12-20T09:30:00.000Z",
  };
  assert.deepEqual(event(later), later);
});
