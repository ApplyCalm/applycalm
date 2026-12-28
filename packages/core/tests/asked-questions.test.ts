// The questions several applications wait with, and which of them are the same question.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { askedQuestions } from "../src/asked-questions.ts";
import { answerQuestion, askQuestion, type QuestionAsk } from "../src/questions.ts";
import { startRun } from "../src/runs.ts";
import { approved, atTime, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const NOTICE = "What is your notice period?";

const asks = async (folder: string, at: number, questions: readonly QuestionAsk[]) => {
  const application = await approved(folder);
  const run = await atTime(folder, at, startRun(application, "codex"));
  for (const question of questions) await atTime(folder, at, askQuestion(run, question));
  return application;
};

void test("the same question of two applications shares what no other question has", () =>
  inFolder(async (folder) => {
    const later = await asks(folder, NOW + MINUTE, [
      { question: `${NOTICE} *`, draft: "One month" },
      { question: "Why do you want to work at Kestrel Maps?" },
      { question: "What is your notice period in weeks?", saveable: false },
    ]);
    const first = await asks(folder, NOW, [{ question: NOTICE, draft: "4 weeks" }]);
    const other = await asks(folder, NOW, [{ question: NOTICE }]);
    const asked = await inStore(folder, askedQuestions(new Set([first, later])));
    assert.deepEqual(
      asked.map(({ application, number, at, draft }) => [application, number, at, draft]),
      [
        [first, 1, iso(NOW), "4 weeks"],
        [later, 1, iso(NOW + MINUTE), "One month"],
        [later, 2, iso(NOW + MINUTE), ""],
        [later, 3, iso(NOW + MINUTE), ""],
      ],
      `no question of ${other}, which was not asked for`,
    );
    const [one, same, ...rest] = asked;
    assert.ok(one?.same !== undefined);
    assert.equal(same?.same, one.same);
    assert.deepEqual(
      rest.map((question) => question.same),
      [undefined, undefined],
    );
  }));

void test("a question with an answer, and an application that is gone, wait no more", () =>
  inFolder(async (folder) => {
    const application = await asks(folder, NOW, [{ question: NOTICE }]);
    const answer = { number: 1, text: "One month", save: false };
    await atTime(folder, NOW, answerQuestion(application, answer));
    const all = new Set([application, 999]);
    assert.deepEqual(await inStore(folder, askedQuestions(all).pipe(Effect.orDie)), []);
  }));
