import assert from "node:assert/strict";
import { test } from "node:test";
import { dueByAnswers, dueTurn } from "../src/fit.ts";
import {
  answerQuestion,
  askQuestion,
  BlankNotAllowed,
  givenAnswers,
  QuestionAnswered,
  savedAnswers,
  toldAnswers,
  waitingQuestions,
} from "../src/questions.ts";
import { append, endRun, startRun } from "../src/runs.ts";
import { answersText } from "../src/tracking.ts";
import { approved, atTime, failure, inStore, iso, lastEvents, NOW, status } from "./filling.ts";
import { inFolder } from "./folder.ts";

const question = "How do you describe your gender?";
const decline = "I prefer not to answer";
const voluntary = {
  question,
  options: ["Another description", decline],
  optionalDemographic: true,
};

void test("a blank field resumes the fill without giving the employer an answer", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, askQuestion(run, { ...voluntary, draft: "A guess" }));
    await atTime(folder, NOW, endRun(run, "ended"));
    const [waiting] = await inStore(folder, waitingQuestions(application));
    assert.equal(waiting?.optionalDemographic, true);
    assert.equal(waiting.draft, "");
    assert.deepEqual(waiting.options, voluntary.options);
    await atTime(folder, NOW, answerQuestion(application, { number: 1, blank: true }));
    assert.deepEqual(await lastEvents(folder, application, 1), [
      { kind: "answer", number: 1, blank: true, saved: false, at: iso(NOW) },
    ]);
    assert.deepEqual(await inStore(folder, waitingQuestions(application)), []);
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    assert.deepEqual(await inStore(folder, toldAnswers(application)), [{ question, blank: true }]);
    assert.deepEqual(await inStore(folder, savedAnswers), []);
    assert.equal(answersText(await inStore(folder, givenAnswers(application))), "[]\n");
    const late = answerQuestion(application, { number: 1, text: decline, save: true });
    assert.ok((await failure(folder, late)) instanceof QuestionAnswered);
    assert.deepEqual(await inStore(folder, savedAnswers), []);
  }));

void test("choosing the form's refusal is an answer and leaving another question blank keeps it", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, askQuestion(run, voluntary));
    const another = "Do you wish to identify as a veteran?";
    await atTime(folder, NOW, askQuestion(run, { question: another, optionalDemographic: true }));
    await atTime(folder, NOW, endRun(run, "ended"));
    await atTime(folder, NOW, answerQuestion(application, { number: 2, blank: true }));
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await atTime(
      folder,
      NOW,
      answerQuestion(application, { number: 1, text: decline, save: true }),
    );
    const given = { question, answer: decline };
    assert.deepEqual(await inStore(folder, givenAnswers(application)), [given]);
    assert.deepEqual(await inStore(folder, toldAnswers(application)), [
      given,
      { question: another, blank: true },
    ]);
    assert.deepEqual(
      (await inStore(folder, savedAnswers)).map(({ answer }) => answer),
      [decline],
    );
  }));

void test("an ordinary or held question refuses a blank even if the agent marks the held one optional", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, askQuestion(run, { question: "When can you start?" }));
    const held = { question: "Do you have a passport?", optionalDemographic: true };
    await atTime(folder, NOW, askQuestion(run, held, true));
    const pending = await inStore(folder, waitingQuestions(application));
    assert.deepEqual(
      pending.map((ask) => ask.optionalDemographic),
      [undefined, undefined],
    );
    for (const number of [1, 2]) {
      const error = await failure(folder, answerQuestion(application, { number, blank: true }));
      assert.ok(error instanceof BlankNotAllowed);
    }
    assert.deepEqual(await inStore(folder, waitingQuestions(application)), pending);
    assert.deepEqual(await inStore(folder, toldAnswers(application)), []);
  }));

// A build that cannot read a blank decision can ask the person again and keep their later answer.
async function answeredAgain(folder: string) {
  const application = await approved(folder);
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, askQuestion(run, voluntary));
  await atTime(folder, NOW, endRun(run, "ended"));
  await atTime(folder, NOW, answerQuestion(application, { number: 1, blank: true }));
  await inStore(
    folder,
    append(run, [{ kind: "answer", number: 1, text: decline, saved: false, at: iso(NOW) }]),
  );
  return application;
}

void test("two answers to one question never let a fill go on past a waiting question", () =>
  inFolder(async (folder) => {
    const application = await answeredAgain(folder);
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    const number = await atTime(folder, NOW, askQuestion(run, { question: "Available from?" }));
    await atTime(folder, NOW, endRun(run, "ended"));
    assert.equal(await inStore(folder, dueByAnswers(application)), "none");
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await atTime(
      folder,
      NOW,
      answerQuestion(application, { number, text: "Next month", save: false }),
    );
    assert.equal(await inStore(folder, dueByAnswers(application)), "fill");
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
  }));

void test("an older build's gap in question numbers cannot give a new field an earlier answer", () =>
  inFolder(async (folder) => {
    const application = await answeredAgain(folder);
    const previous = await atTime(folder, NOW, startRun(application, "codex"));
    // The old build counted the hidden blank decision when it numbered the next question.
    await inStore(
      folder,
      append(previous, [
        {
          kind: "question",
          number: 3,
          question: "Available from?",
          draft: "",
          saveable: true,
          at: iso(NOW),
        },
      ]),
    );
    await atTime(folder, NOW, endRun(previous, "ended"));
    await atTime(
      folder,
      NOW,
      answerQuestion(application, { number: 3, text: "Next month", save: false }),
    );
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    const office = "Preferred office?";
    const number = await atTime(folder, NOW, askQuestion(run, { question: office }));
    assert.deepEqual(await inStore(folder, toldAnswers(application)), [
      { question, answer: decline },
      { question: "Available from?", answer: "Next month" },
    ]);
    const waiting = await inStore(folder, waitingQuestions(application));
    assert.deepEqual(
      waiting.map((asked) => [asked.number, asked.question]),
      [[number, office]],
    );
    assert.equal(number, 4);
  }));
