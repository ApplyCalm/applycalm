import assert from "node:assert/strict";
import { test } from "node:test";
import { dueTurn } from "../src/fit.ts";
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
import { endRun, startRun } from "../src/runs.ts";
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
