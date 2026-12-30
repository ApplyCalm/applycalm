// The fake harness's acts that name the person's answer to a question the turn's task holds.
import assert from "node:assert/strict";
import { test } from "node:test";
import { withAnswers } from "../src/fake-harness.ts";

/** The agent's act that types `text` into the element `ref` names. */
const typeText = (text: unknown) => ({
  name: "ac_browser_act",
  arguments: { action: { kind: "type", ref: "e9", text } },
});

/** The agent's act that picks `option` in the list `ref` names. */
const pick = (option: unknown) => ({
  name: "ac_browser_act",
  arguments: { action: { action: "select", ref: "e4", option } },
});

void test("a decision to leave a field blank supplies no text and keeps the other answers usable", () => {
  const answers = [
    { question: "Gender", blank: true },
    { question: "Why us?", answer: "Maps." },
  ];
  const task = JSON.stringify({ answers });
  assert.deepEqual(withAnswers(typeText({ answerOf: "Why us?" }), task), typeText("Maps."));
  assert.throws(() => withAnswers(pick({ answerOf: "Gender" }), task), /no answer to "Gender"/);
});

void test("a fake act types the person's answer to a question the turn's task holds, as the agent would read it", () => {
  const data = { cv: "resume.pdf", answers: [{ question: "Why us?", answer: "Maps." }] };
  const task = ["Fill the application form.", "The data is one object:", JSON.stringify(data)].join(
    "\n",
  );
  assert.deepEqual(withAnswers(typeText({ answerOf: "Why us?" }), task), typeText("Maps."));
  // An option of a list is named the same way.
  assert.deepEqual(withAnswers(pick({ answerOf: "Why us?" }), task), pick("Maps."));
  // Text written out, and a call that is no act, go as they are.
  assert.deepEqual(withAnswers(typeText("Rana"), task), typeText("Rana"));
  const read = { name: "ac_browser_snapshot", arguments: {} };
  assert.deepEqual(withAnswers(read, task), read);
  // A task with no answer to the question means the app did not hand it over.
  assert.throws(
    () => withAnswers(typeText({ answerOf: "Salary?" }), task),
    /no answer to "Salary\?"/,
  );
  assert.throws(
    () => withAnswers(typeText({ answerOf: "Why us?" }), "Fill the form."),
    /no answer to "Why us\?"/,
  );
});
