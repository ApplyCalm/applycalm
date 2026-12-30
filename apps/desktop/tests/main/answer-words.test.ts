// The words a Yes or No on a held question is kept in (Question 79): the app's own message files,
// so the answer reads in the language of the question it answers.
import assert from "node:assert/strict";
import { test } from "node:test";
import { givenAnswer } from "../../src/main/answer-words.ts";

// Made-up data only (AGENTS.md, rule 8).
void test("a Yes or No carries the app's own words for it in English and Arabic", () => {
  assert.deepEqual(givenAnswer({ application: "3", number: 2, choice: "no", save: true }), {
    number: 2,
    choice: "no",
    save: true,
    words: { en: { yes: "Yes", no: "No" }, ar: { yes: "نعم", no: "لا" } },
  });
});

void test("the blank decision carries no answer words", () => {
  assert.deepEqual(givenAnswer({ application: "3", number: 1, blank: true }), {
    number: 1,
    blank: true,
  });
});

void test("the person's words go on as they are", () => {
  assert.deepEqual(
    givenAnswer({ application: "3", number: 1, text: "From 1 March", save: false }),
    {
      number: 1,
      save: false,
      text: "From 1 March",
    },
  );
});
