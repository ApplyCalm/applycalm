// The Saved answers page's store (PRD, Screens: "Searchable, editable, deletable"): the answers the
// person saved on question cards, which they read, change and remove, and which the agent's lookup
// then reads as they left them. Claude chose these while the owner was away (PROGRESS, Questions 17).
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerQuestion, askQuestion, savedAnswers } from "../src/questions.ts";
import { startRun } from "../src/runs.ts";
import {
  editSavedAnswer,
  listSavedAnswers,
  removeSavedAnswer,
  SavedAnswerNotFound,
} from "../src/saved-answers.ts";
import { approved, atTime, failure, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const START = "When could you start?";
const WHY = "Why do you want to work at Kestrel Maps?";
const WHY_AR = "أرسم خرائط يقرؤها السائقون كل يوم.";

/** Two answers saved on one application's cards: START a minute after NOW, WHY two minutes after. */
const twoSaved = async (folder: string) => {
  const application = await approved(folder);
  const fill = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, askQuestion(fill, { question: START }));
  await atTime(folder, NOW, askQuestion(fill, { question: WHY }));
  const save = (number: number, text: string, at: number) =>
    atTime(folder, at, answerQuestion(application, { number, text, save: true }));
  await save(1, "From 1 March", NOW + MINUTE);
  await save(2, WHY_AR, NOW + 2 * MINUTE);
  const [why, start] = await inStore(folder, listSavedAnswers);
  if (why === undefined || start === undefined) throw new Error("Two answers were not saved.");
  return { why, start };
};

/** What the agent's lookup reads (ac_qa_lookup), without the ids. */
const forTheAgent = async (folder: string) =>
  (await inStore(folder, savedAnswers)).map(({ question, answer, language }) => ({
    question,
    answer,
    language,
  }));

void test("the saved answers list each question with its answer, its language and its last change, the newest first", () =>
  inFolder(async (folder) => {
    const { why, start } = await twoSaved(folder);
    assert.deepEqual(
      [why, start].map(({ question, answer, language, updatedAt }) => ({
        question,
        answer,
        language,
        updatedAt,
      })),
      [
        { question: WHY, answer: WHY_AR, language: "ar", updatedAt: iso(NOW + 2 * MINUTE) },
        { question: START, answer: "From 1 March", language: "en", updatedAt: iso(NOW + MINUTE) },
      ],
    );
  }));

void test("an edit keeps the person's new words in their language, first in the list, and the agent reads them", () =>
  inFolder(async (folder) => {
    const { start } = await twoSaved(folder);
    await atTime(folder, NOW + 5 * MINUTE, editSavedAnswer(start.id, "من أول مارس"));
    const [first] = await inStore(folder, listSavedAnswers);
    assert.deepEqual(first, {
      id: start.id,
      question: START,
      answer: "من أول مارس",
      language: "ar",
      updatedAt: iso(NOW + 5 * MINUTE),
    });
    assert.deepEqual(await forTheAgent(folder), [
      { question: START, answer: "من أول مارس", language: "ar" },
      { question: WHY, answer: WHY_AR, language: "ar" },
    ]);
  }));

void test("an edit or a removal of an answer no longer saved fails, and changes nothing", () =>
  inFolder(async (folder) => {
    const { why, start } = await twoSaved(folder);
    await inStore(folder, removeSavedAnswer(why.id));
    const gone = new SavedAnswerNotFound({ id: why.id });
    assert.deepEqual(await failure(folder, editSavedAnswer(why.id, "Maps couriers read.")), gone);
    assert.deepEqual(await failure(folder, removeSavedAnswer(why.id)), gone);
    assert.deepEqual(await inStore(folder, listSavedAnswers), [start]);
    assert.deepEqual(await forTheAgent(folder), [
      { question: START, answer: "From 1 March", language: "en" },
    ]);
  }));

for (const question of ["What hours can you work?", "WHEN COULD YOU START?"])
  void test(`a late edit or removal cannot reach a new answer to "${question}"`, () =>
    inFolder(async (folder) => {
      const { why } = await twoSaved(folder);
      const application = await approved(folder);
      const fill = await atTime(folder, NOW, startRun(application, "codex"));
      await atTime(folder, NOW, askQuestion(fill, { question }));
      await inStore(folder, removeSavedAnswer(why.id));
      await atTime(
        folder,
        NOW + 3 * MINUTE,
        answerQuestion(application, {
          number: 1,
          text: "In the morning",
          save: true,
        }),
      );
      const saved = await inStore(folder, listSavedAnswers);
      assert.ok(saved[0] && saved[0].id > why.id);
      const gone = new SavedAnswerNotFound({ id: why.id });
      assert.deepEqual(await failure(folder, editSavedAnswer(why.id, "Later.")), gone);
      assert.deepEqual(await failure(folder, removeSavedAnswer(why.id)), gone);
      assert.deepEqual(await inStore(folder, listSavedAnswers), saved);
    }));

void test("an edit begun under a saved question's words fails once a card saves an answer to them in another case, and changes nothing", () =>
  inFolder(async (folder) => {
    const { start } = await twoSaved(folder);
    // What reads an answer reads its question too, so an edit made under some words stays under them.
    const later = "when could you START?";
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, askQuestion(fill, { question: later }));
    const given = { number: 1, text: "From 8 March", save: true };
    await atTime(folder, NOW + 3 * MINUTE, answerQuestion(application, given));
    const gone = new SavedAnswerNotFound({ id: start.id });
    assert.deepEqual(await failure(folder, editSavedAnswer(start.id, "From 1 April")), gone);
    const [moved] = await inStore(folder, listSavedAnswers);
    assert.deepEqual([moved?.question, moved?.answer], [later, "From 8 March"]);
    assert.notEqual(moved?.id, start.id);
  }));

void test("an edited answer keeps no language that its new letters leave open", () =>
  inFolder(async (folder) => {
    const application = await approved(folder, undefined, "de");
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(
      folder,
      NOW,
      askQuestion(fill, { question: START, draft: "Ab dem 1. März", draftLanguage: "de" }),
    );
    const given = { number: 1, text: "Ab dem 1. März", save: true };
    await atTime(folder, NOW, answerQuestion(application, given));
    assert.equal((await inStore(folder, listSavedAnswers))[0]?.language, "de");
    const languageAfter = async (text: string) => {
      const [saved] = await inStore(folder, listSavedAnswers);
      await inStore(folder, editSavedAnswer(saved?.id ?? 0, text));
      return (await inStore(folder, listSavedAnswers))[0]?.language;
    };
    assert.equal(await languageAfter("Ab dem 1. März"), "de");
    assert.equal(await languageAfter("From 1 April"), "und");
    assert.equal(await languageAfter("من أول أبريل"), "ar");
  }));

void test("an answer saved to one question leaves the answer to one that only looks like it", () =>
  inFolder(async (folder) => {
    const pairs = [
      ["Do you handle H₂?", "Do you handle H2?"],
      ["Is the site 10² m away?", "Is the site 102 m away?"],
      ["Which class, Ⅳ?", "Which class, IV?"],
    ].flat();
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    for (const question of pairs) await atTime(folder, NOW, askQuestion(fill, { question }));
    for (const at of pairs.keys())
      await atTime(
        folder,
        NOW + MINUTE,
        answerQuestion(application, { number: at + 1, text: `Answer ${at}`, save: true }),
      );
    assert.deepEqual(
      (await inStore(folder, savedAnswers)).map(({ question, answer }) => [question, answer]),
      pairs.map((question, at) => [question, `Answer ${at}`]),
    );
  }));

void test("a question with an accent written as a mark of its own keeps one answer, the newest", () =>
  inFolder(async (folder) => {
    for (const [at, question] of [
      "Votre exp\u00E9rience ?",
      "Votre expe\u0301rience ?",
    ].entries()) {
      const application = await approved(folder);
      const fill = await atTime(folder, NOW, startRun(application, "codex"));
      await atTime(folder, NOW, askQuestion(fill, { question }));
      const given = { number: 1, text: `${at + 2} ans`, save: true };
      await atTime(folder, NOW + at * MINUTE, answerQuestion(application, given));
    }
    assert.deepEqual(
      (await inStore(folder, savedAnswers)).map(({ answer }) => answer),
      ["3 ans"],
    );
  }));
