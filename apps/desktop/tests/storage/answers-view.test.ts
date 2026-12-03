// The Saved answers page's calls on a real workspace file (PRD, Screens: "Searchable, editable,
// deletable"): each answer in the page's words, and an edit and a removal by the page's id. Claude
// chose these while the owner was away (PROGRESS, Questions 17).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication } from "@applycalm/core/applications";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, startRun } from "@applycalm/core/runs";
import { SavedAnswerNotFound } from "@applycalm/core/saved-answers";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { editAnswer, listAnswers, removeAnswer } from "../../src/main/answers-view.ts";
import { parseSavedAnswers } from "../../src/shared/answers.ts";

// Each test's database, in a folder of the build output that git ignores (AGENTS.md, rule 1).
const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "storage-tests");
mkdirSync(runs, { recursive: true });
const fresh = () => mkdtempSync(join(runs, "answers-view-"));
const run = <A, E>(folder: string, body: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(Effect.provide(body, storageLayer(folder)));

// Made-up data only (AGENTS.md, rule 8).
const START = "When could you start?";

/** A folder whose person saved `text` as the answer to START on a question card. */
async function savedStart(text: string): Promise<string> {
  const folder = fresh();
  const application = await run(
    folder,
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: "https://jobs.example.com/orchard-lane/support",
      status: "in_progress",
    }),
  );
  const fill = await run(folder, startRun(application, "codex"));
  await run(folder, askQuestion(fill, { question: START }));
  await run(folder, endRun(fill, "ended"));
  await run(folder, answerQuestion(application, { number: 1, text, save: true }));
  return folder;
}

void test("the page lists each saved answer by a text id, with its language and its last change", async () => {
  const folder = await savedStart("From 1 March");
  const [listed] = parseSavedAnswers(await run(folder, listAnswers));
  assert.deepEqual(listed === undefined ? [] : [listed.question, listed.answer, listed.language], [
    START,
    "From 1 March",
    "en",
  ]);
  assert.match(listed?.id ?? "", /^\d+$/);
  assert.ok(Number.isFinite(Date.parse(listed?.changedAt ?? "")));
});

void test("an edit and a removal by the page's id change the saved answer, and a second removal fails", async () => {
  const folder = await savedStart("From 1 March");
  const [listed] = await run(folder, listAnswers);
  const id = listed?.id ?? "";
  await run(folder, editAnswer({ id, text: "من أول مارس" }));
  const [edited] = await run(folder, listAnswers);
  assert.deepEqual([edited?.answer, edited?.language], ["من أول مارس", "ar"]);
  await run(folder, removeAnswer(id));
  assert.deepEqual(await run(folder, listAnswers), []);
  const again = await run(folder, Effect.flip(removeAnswer(id)));
  assert.deepEqual(again, new SavedAnswerNotFound({ id: Number(id) }));
});
