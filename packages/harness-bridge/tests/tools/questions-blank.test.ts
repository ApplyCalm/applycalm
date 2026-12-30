import assert from "node:assert/strict";
import { test } from "node:test";
import { answerQuestion, waitingQuestions } from "@applycalm/core/questions";
import { Schema } from "effect";
import { fillTurn } from "../../src/tools/job-task.ts";
import { call, Found, looked, saved, store, withRun, wordsOf } from "./fill-run.ts";

const question = "What is your gender?";
const options = ["Another description", "Prefer not to say"];
const optional = { question, options, optionalDemographic: true };

void test("ac_ask_user keeps a blank decision separate from every option a form offers", () =>
  withRun("blank-decision", async ({ server, folder, application, asked }) => {
    assert.equal((await call(server, "ac_ask_user", optional))?.isError, false);
    const [card] = await store(folder, waitingQuestions(application));
    assert.equal(card?.optionalDemographic, true);
    assert.deepEqual(card.options, options);
    await store(folder, answerQuestion(application, { number: 1, blank: true }));
    const repeated = await call(server, "ac_ask_user", { question: " WHAT is your gender? " });
    assert.equal(repeated?.isError, true);
    const message = repeated.content[0]?.text ?? "";
    assert.match(message, /leave this field blank/i);
    assert.doesNotMatch(message, /type that answer|prefer not to say/i);
    assert.equal(asked(), 1);
    assert.deepEqual(await looked(server, question), []);
  }));

void test("a saved choice in another language stays available if the person leaves the field blank", () =>
  withRun("blank-saved", async ({ server, folder, other, application }) => {
    const original = "أفضل عدم الإجابة";
    await saved(folder, other, question, original);
    const found = await call(server, "ac_qa_lookup", { question });
    const [answer] = Schema.decodeUnknownSync(Found)(found?.structuredContent).answers;
    assert.ok(answer);
    assert.equal(answer.language, "ar");
    const ask = {
      ...optional,
      draft: "Prefer not to say",
      draftLanguage: "en",
      fromSaved: answer.id,
    };
    assert.equal((await call(server, "ac_ask_user", ask))?.isError, false);
    const [card] = await store(folder, waitingQuestions(application));
    assert.equal(card?.optionalDemographic, true);
    assert.deepEqual(card.original, { text: original, language: "ar" });
    assert.equal(card.draft, ask.draft);
    await store(folder, answerQuestion(application, { number: 1, blank: true }));
    assert.deepEqual(await looked(server, question), [[question, original]]);
  }));

void test("marking a question optional cannot change who fills it", () =>
  withRun("blank-held", async ({ server, folder, application }) => {
    const ask = (text: string) =>
      call(server, "ac_ask_user", { question: text, optionalDemographic: true });
    assert.equal((await ask("What is your date of birth?"))?.isError, true);
    assert.equal((await ask("Do you have a passport?"))?.isError, false);
    const cards = await store(folder, waitingQuestions(application));
    assert.equal(cards.length, 1);
    assert.equal(cards[0]?.yesNo, true);
    assert.equal(cards[0]?.optionalDemographic, undefined);
    const bad = await call(server, "ac_ask_user", { question, optionalDemographic: "yes" });
    assert.ok(bad === undefined || bad.isError);
  }));

void test("the fill asks about voluntary disclosures after checking saved answers, and respects a blank", () =>
  withRun("blank-instructions", async ({ server }) => {
    const { prompt, task } = fillTurn({
      job: { company: "Kestrel Maps", role: "Cartographer", description: "Maps.", language: "en" },
      form: "https://jobs.example/maps",
      appLanguage: "en",
      cv: "maps.pdf",
      answers: [{ question, blank: true }],
      pictures: [],
      messages: [],
      newMessages: [],
    });
    assert.match(prompt, /demographic or equal opportunity/i);
    assert.match(prompt, /ac_qa_lookup[^\n]*use a saved answer[^\n]*form's language/i);
    assert.match(prompt, /refusal[^\n]*only if the person chose it/i);
    assert.match(prompt, /ac_qa_lookup[^\n]*ac_ask_user[^\n]*optionalDemographic/);
    assert.match(prompt, /blank is true[^\n]*do not[^\n]*select/i);
    assert.match(prompt, /already filled it[^\n]*do not advance[^\n]*next[^\n]*hand[^\n]*back/i);
    assert.doesNotMatch(prompt, /Leave an optional field empty\./);
    assert.match(task, /"blank":true/);
    const words = await wordsOf(server, "ac_ask_user");
    assert.match(words, /optionalDemographic/);
    assert.match(words, /only when[^.]*optional/i);
  }));
