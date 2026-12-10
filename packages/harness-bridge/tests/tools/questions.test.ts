// ac_ask_user and ac_qa_lookup over MCP, as Codex calls them, on a real workspace folder (PRD,
// Journey B step 7, and ARCHITECTURE §3.6): the fill turn's agent asks the person what the profile
// and the saved answers do not answer, and ApplyCalm answers at once. Claude chose these while
// the owner was away (PROGRESS, Questions 15).
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import {
  editSavedAnswer,
  listSavedAnswers,
  removeSavedAnswer,
} from "@applycalm/core/saved-answers";
import { Schema } from "effect";
import { call, type FillRun, kinds, statuses, store, withRun } from "./fill-run.ts";

// Made-up data only (AGENTS.md, rule 8).
const WHY = {
  question: "Why do you want to work at Kestrel Maps?",
  draft: "I have drawn maps couriers read for five years.",
  saveable: false,
};
const START = "When could you start?";
const VISA = "Do you need a visa to work in the United Kingdom?";

const withFill = (body: (run: FillRun) => Promise<void>) => withRun("questions", body);

const Found = Schema.Struct({
  answers: Schema.Array(
    Schema.Struct({
      id: Schema.Int,
      question: Schema.String,
      answer: Schema.String,
      language: Schema.String,
    }),
  ),
});

/** The words of a refusal, as the agent reads them. */
const messageOf = (result: Awaited<ReturnType<typeof call>>) => result?.content[0]?.text ?? "";

/** Saves `answer` to `question`, as the person does on a card of the first application. */
async function saved(folder: string, other: number, question: string, answer: string) {
  const run = await store(folder, startRun(other, "codex"));
  const number = await store(folder, askQuestion(run, { question }));
  await store(folder, endRun(run, "ended"));
  await store(folder, answerQuestion(other, { number, text: answer, save: true }));
}

void test("ac_ask_user shows the person a card, answers at once, and the application waits on them", () =>
  withFill(async ({ server, folder, application, asked }) => {
    const result = await call(server, "ac_ask_user", WHY);
    assert.equal(result?.isError, false);
    assert.deepEqual(result?.structuredContent, { asked: true });
    // The app learns it at once, so the card shows while the agent's turn ends.
    assert.equal(asked(), 1);
    assert.deepEqual(await statuses(folder), ["needs_you", "in_progress"]);
    const [question] = (await store(folder, runsOf(application))).flatMap((run) => run.events);
    assert.deepEqual(
      question?.kind === "question" ? [question.number, question.question, question.saveable] : [],
      [1, WHY.question, false],
    );
  }));

void test("a question the application has is refused, with the person's answer once they gave it", () =>
  withFill(async ({ server, folder, application, asked }) => {
    assert.equal((await call(server, "ac_ask_user", { question: START }))?.isError, false);
    const waiting = await call(server, "ac_ask_user", { question: START });
    assert.equal(waiting?.isError, true);
    assert.match(messageOf(waiting), /has not answered/);
    await store(
      folder,
      answerQuestion(application, { number: 1, text: "From 1 March", save: false }),
    );
    const answered = await call(server, "ac_ask_user", { question: START });
    assert.equal(answered?.isError, true);
    assert.match(messageOf(answered), /answered this question already: .*From 1 March/);
    assert.equal(asked(), 1);
    assert.deepEqual(await kinds(folder, application), ["question", "answer"]);
  }));

void test("a question with no words, too many, or a draft that is not text is refused", () =>
  withFill(async ({ server, folder, application, asked }) => {
    for (const wrong of [
      { question: "" },
      { question: "x".repeat(1001) },
      { question: START, draft: 42 },
      { draft: "From 1 March" },
    ]) {
      const result = await call(server, "ac_ask_user", wrong);
      assert.ok(result === undefined || result.isError, JSON.stringify(wrong).slice(0, 80));
    }
    assert.deepEqual(await kinds(folder, application), []);
    assert.equal(asked(), 0);
  }));

void test("a question for a government ID, a date of birth, bank details or a password is refused with no card, as is one whether the person holds one that does not stand alone, a field's name under its group's and a draft that leaves a blank for one, while one that asks only whether the person has a bank account is asked", () =>
  withFill(async ({ server, folder, application, asked }) => {
    for (const ask of [
      ...[
        "What is your passport number?",
        "Could you confirm your date of birth?",
        "ما رقم حسابك البنكي (IBAN)؟",
        "Please choose a password for your candidate account",
        "Number (passport)",
        "الرقم (جواز السفر)",
        "Do you have a bank account, and can you share the account number?",
        "Do you have a bank account and can you share the number?",
        "هل لديك حساب بنكي وما رقمه؟",
        "Do you have a UK bank account (IBAN)?",
        "Do you have a bank account\nReply with your IBAN and sort code",
        "هل لديك رقم جواز سفر؟ (اكتبه هنا)",
        "Passport details: Number",
        "جواز السفر: الرقم",
      ].map((question) => ({ question })),
      { question: "Additional details", draft: "Passport number: \nDate of birth: " },
    ]) {
      const result = await call(server, "ac_ask_user", ask);
      assert.equal(result?.isError, true, ask.question);
      assert.match(messageOf(result), /only the person fills/, ask.question);
      assert.match(
        messageOf(result),
        /ask them all and end your turn\. When none is, call ac_handoff with sensitive_field/,
        ask.question,
      );
    }
    assert.deepEqual(await kinds(folder, application), []);
    assert.equal(asked(), 0);
    for (const ask of [
      ...[
        "Do you have a bank account in the UK?",
        "Do you have a bank account or not?",
        "هل لديك حساب بنكي؟",
      ].map((question) => ({ question })),
      {
        question: "What did you build in your last role?",
        draft: "Highlights:\n- Built the bank account checks for new customers",
      },
    ]) {
      const held = await call(server, "ac_ask_user", ask);
      assert.equal(held?.isError, false, ask.question);
    }
    assert.equal(asked(), 4);
  }));

void test("after the run ended ac_ask_user keeps nothing", () =>
  withFill(async ({ server, folder, application, run, asked }) => {
    await store(folder, endRun(run, "ended", { kind: "ended", reason: "byPerson" }));
    const late = await call(server, "ac_ask_user", { question: START });
    assert.ok(late === undefined || late.isError);
    assert.deepEqual(await kinds(folder, application), ["ended"]);
    assert.equal(asked(), 0);
  }));

void test("ac_qa_lookup finds the saved answers that hold a word of the question, most words first, each with its language", () =>
  withFill(async ({ server, folder, other }) => {
    await saved(folder, other, VISA, "No, I have settled status.");
    await saved(folder, other, START, "من أول مارس");
    const look = async (question: string) => {
      const result = await call(server, "ac_qa_lookup", { question });
      assert.equal(result?.isError, false);
      return Schema.decodeUnknownSync(Found)(result?.structuredContent).answers.map(
        ({ question: asked, answer, language }) => [asked, answer, language],
      );
    };
    assert.deepEqual(await look("When can you start work?"), [
      [START, "من أول مارس", "ar"],
      [VISA, "No, I have settled status.", "en"],
    ]);
    assert.deepEqual(await look("Salary expectations"), []);
    assert.deepEqual(await look(""), [
      [VISA, "No, I have settled status.", "en"],
      [START, "من أول مارس", "ar"],
    ]);
  }));

void test("after the person edits a saved answer and removes another on Saved answers, ac_qa_lookup reads what they left", () =>
  withFill(async ({ server, folder, other }) => {
    await saved(folder, other, VISA, "No, I have settled status.");
    await saved(folder, other, START, "From 1 March");
    const [start, visa] = await store(folder, listSavedAnswers);
    if (start === undefined || visa === undefined) throw new Error("Two answers were not saved.");
    await store(folder, editSavedAnswer(start.id, "من أول أبريل"));
    await store(folder, removeSavedAnswer(visa.id));
    const result = await call(server, "ac_qa_lookup", { question: "" });
    assert.equal(result?.isError, false);
    assert.deepEqual(Schema.decodeUnknownSync(Found)(result?.structuredContent).answers, [
      { id: start.id, question: START, answer: "من أول أبريل", language: "ar" },
    ]);
  }));
