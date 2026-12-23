// The saved answer a draft of ac_ask_user came from, over MCP on a real workspace folder
// (ARCHITECTURE §3.6): only one ac_qa_lookup gave this turn's agent, unchanged since.
import assert from "node:assert/strict";
import { test } from "node:test";
import { waitingQuestions } from "@applycalm/core/questions";
import { editSavedAnswer, listSavedAnswers } from "@applycalm/core/saved-answers";
import { call, looked, saved, store, withRun } from "./fill-run.ts";

void test("ac_ask_user keeps the saved answer its draft translates, and refuses one the agent was not given as it is now", () =>
  withRun("from-saved", async ({ server, folder, other, application, asked }) => {
    await saved(folder, other, "متى يمكنك البدء؟", "من أول فبراير");
    await saved(folder, other, "What is your passport number?", "K0000000");
    const rows = await store(folder, listSavedAnswers);
    const idOf = (answer: string) => rows.find((row) => row.answer === answer)?.id ?? 0;
    const ask = { question: "When can you start?", draft: "From 1 March" };
    const refused = async (fromSaved: number) => {
      const result = await call(server, "ac_ask_user", { ...ask, fromSaved });
      assert.equal(result?.isError, true);
      return result?.content[0]?.text ?? "";
    };
    const start = { id: idOf("من أول فبراير") };
    // Before a lookup, no id is one the agent was given.
    const words = await refused(start.id);
    assert.match(words, /Look it up again with ac_qa_lookup/);
    assert.equal((await looked(server, "")).length, 1);
    // The refusal of an answer the lookup withholds tells nothing one with no such answer doesn't.
    assert.equal(await refused(idOf("K0000000")), words);
    assert.equal(await refused(999), words);
    await store(folder, editSavedAnswer(start.id, "من أول مارس"));
    assert.equal(await refused(start.id), words);
    assert.equal(asked(), 0);
    assert.deepEqual(await store(folder, waitingQuestions(application)), []);
    assert.deepEqual(await looked(server, ""), [["متى يمكنك البدء؟", "من أول مارس"]]);
    const kept = await call(server, "ac_ask_user", { ...ask, fromSaved: start.id });
    assert.equal(kept?.isError, false);
    const [waiting] = await store(folder, waitingQuestions(application));
    assert.deepEqual(waiting?.original, { text: "من أول مارس", language: "ar" });
  }));

void test("ac_ask_user keeps the language of its draft, and refuses words in place of its code", () =>
  withRun("draft-language", async ({ server, folder, application }) => {
    const ask = { question: "Wann können Sie anfangen?", draft: "Ab dem 1. März" };
    const words = await call(server, "ac_ask_user", { ...ask, draftLanguage: "German" });
    assert.ok(words === undefined || words.isError);
    const kept = await call(server, "ac_ask_user", { ...ask, draftLanguage: "DE" });
    assert.equal(kept?.isError, false);
    const [waiting] = await store(folder, waitingQuestions(application));
    assert.equal(waiting?.draftLanguage, "de");
  }));
