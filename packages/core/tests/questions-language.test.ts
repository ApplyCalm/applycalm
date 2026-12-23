// The language an answer is saved in, and the saved answer a draft came from (ARCHITECTURE §6.2,
// §12.5): a language nobody knows is kept as unknown, so the person reviews the answer's next use.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answerQuestion,
  askQuestion,
  NoSuchSavedAnswer,
  savedAnswers,
  waitingQuestions,
} from "../src/questions.ts";
import { startRun } from "../src/runs.ts";
import { approved, atTime, failure, inStore, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const WHY = "Why do you want to work at Kestrel Maps?";
const START = "When could you start?";
const BANK = "Do you have a bank account in the UK?";
const WORDS = { en: { yes: "Yes", no: "No" }, ar: { yes: "نعم", no: "لا" } };

/** A fill run of an approved application, which has asked `questions`. */
const asking = async (folder: string, ...questions: Parameters<typeof askQuestion>[1][]) => {
  const application = await approved(folder);
  const fill = await atTime(folder, NOW, startRun(application, "codex"));
  for (const question of questions) await atTime(folder, NOW, askQuestion(fill, question));
  return { application, fill };
};

const replySaving = (folder: string, application: number, number: number, text: string) =>
  atTime(folder, NOW + MINUTE, answerQuestion(application, { number, text, save: true }));

void test("an answer typed on a German application is saved with no known language, and a yes in the app's own words", () =>
  inFolder(async (folder) => {
    const application = await approved(folder, undefined, "de");
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, askQuestion(fill, { question: START }));
    await atTime(folder, NOW, askQuestion(fill, { question: WHY }));
    await atTime(folder, NOW, askQuestion(fill, { question: BANK }, true));
    await replySaving(folder, application, 1, "From 1 March");
    await replySaving(folder, application, 2, "لأنني أحب الخرائط");
    const yes = { number: 3, choice: "yes" as const, words: WORDS, save: true };
    await atTime(folder, NOW + MINUTE, answerQuestion(application, yes));
    assert.deepEqual(
      (await inStore(folder, savedAnswers)).map(({ answer, language }) => [answer, language]),
      [
        ["From 1 March", "und"],
        ["لأنني أحب الخرائط", "ar"],
        ["Yes", "en"],
      ],
    );
  }));

void test("a draft the person sends as the agent wrote it is saved in the language the agent gave it, and one they changed is not", () =>
  inFolder(async (folder) => {
    const application = await approved(folder, undefined, "de");
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    for (const question of [START, WHY])
      await atTime(
        folder,
        NOW,
        askQuestion(fill, { question, draft: "Ab dem 1. März", draftLanguage: "de" }),
      );
    await replySaving(folder, application, 1, "Ab dem 1. März");
    await replySaving(folder, application, 2, "From 1 March");
    assert.deepEqual(
      (await inStore(folder, savedAnswers)).map(({ answer, language }) => [answer, language]),
      [
        ["Ab dem 1. März", "de"],
        ["From 1 March", "und"],
      ],
    );
  }));

void test("a draft whose language the agent does not give, or gives against its letters, is saved with none known", () =>
  inFolder(async (folder) => {
    const application = await approved(folder, undefined, "de");
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const drafts = [
      { draft: "From 1 March" },
      { draft: "From 1 April", draftLanguage: "en" },
      { draft: "3月1日から", draftLanguage: "ja" },
      { draft: "С 1 марта", draftLanguage: "de" },
      { draft: "4月1日から", draftLanguage: "ru" },
      { draft: "60000" },
    ];
    for (const [at, draft] of drafts.entries()) {
      await atTime(folder, NOW, askQuestion(fill, { question: `Question ${at}?`, ...draft }));
      await replySaving(folder, application, at + 1, draft.draft);
    }
    assert.deepEqual(
      (await inStore(folder, savedAnswers)).map(({ answer, language }) => [answer, language]),
      [
        ["From 1 March", "und"],
        ["From 1 April", "en"],
        ["3月1日から", "ja"],
        ["С 1 марта", "und"],
        ["4月1日から", "und"],
        ["60000", "de"],
      ],
    );
  }));

void test("a draft put in the form's language keeps the saved answer it came from beside it", () =>
  inFolder(async (folder) => {
    const { application, fill } = await asking(folder, { question: START });
    await replySaving(folder, application, 1, "من أول مارس");
    const [saved] = await inStore(folder, savedAnswers);
    if (saved === undefined) throw new Error("The answer was not saved.");
    const ask = { question: "Your start date", draft: "From 1 March", fromSaved: saved.id };
    await atTime(folder, NOW, askQuestion(fill, ask, false, new Map([[saved.id, saved]])));
    const [waiting] = await inStore(folder, waitingQuestions(application));
    assert.equal(waiting?.draft, "From 1 March");
    assert.deepEqual(waiting.original, { text: "من أول مارس", language: "ar" });
    // The person's yes to the draft saves it under the form's words, and the first answer stays.
    await replySaving(folder, application, 2, "From 1 March");
    assert.deepEqual(
      (await inStore(folder, savedAnswers)).map(({ answer, language }) => [answer, language]),
      [
        ["من أول مارس", "ar"],
        ["From 1 March", "en"],
      ],
    );
  }));

void test("a draft from a saved answer that is gone, changed or never looked up is refused, and asks nothing", () =>
  inFolder(async (folder) => {
    const { application, fill } = await asking(folder, { question: START });
    await replySaving(folder, application, 1, "From 1 March");
    const [saved] = await inStore(folder, savedAnswers);
    if (saved === undefined) throw new Error("The answer was not saved.");
    const ask = { question: WHY, draft: "Ab dem 1. März", fromSaved: saved.id };
    for (const seen of [
      new Map(),
      new Map([[41, { ...saved, id: 41 }]]),
      new Map([[saved.id, { ...saved, answer: "From 1 April" }]]),
      new Map([[saved.id, { ...saved, question: "Your start date" }]]),
    ]) {
      const refused = await failure(folder, askQuestion(fill, ask, false, seen));
      assert.ok(refused instanceof NoSuchSavedAnswer);
    }
    const gone = askQuestion(fill, { ...ask, fromSaved: 41 }, false, new Map([[41, saved]]));
    assert.ok((await failure(folder, gone)) instanceof NoSuchSavedAnswer);
    assert.deepEqual(await inStore(folder, waitingQuestions(application)), []);
  }));
