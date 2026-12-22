// The Saved answers page's store (PRD, Screens: "Searchable, editable, deletable"): the answers the
// person saved on question cards, which they read, change and remove. The agent's lookup reads the
// same rows (questions.ts). Claude chose these while the owner was away (PROGRESS, Questions 17).
import { Clock, Data, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { languageIn } from "./languages.ts";
import { answerColumns } from "./questions.ts";

/** No saved answer has this id, as when the person removed it in another window. */
export class SavedAnswerNotFound extends Data.TaggedError("SavedAnswerNotFound")<{
  readonly id: number;
}> {}

const ListedAnswer = Schema.Struct({
  id: Schema.Int,
  question: Schema.String,
  answer: Schema.String,
  language: Schema.String,
  updatedAt: Schema.String,
});
export type ListedAnswer = typeof ListedAnswer.Type;

/** The answers the agent may type without asking, as the page lists them: the newest change first. */
export const listSavedAnswers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const findAll = SqlSchema.findAll({
    Request: Schema.Void,
    Result: ListedAnswer,
    execute: () => sql`
      SELECT id, question_canonical AS question, answer_text AS answer,
        COALESCE(language_code, language) AS language, updated_at AS updatedAt
      FROM qa_memory WHERE auto_fill = 1 ORDER BY updated_at DESC, id DESC
    `,
  });
  return yield* findAll(undefined);
});

/** Fails with SavedAnswerNotFound when the statement `changed` no row of saved answer `id`. */
const changedOne = (id: number, changed: readonly unknown[]) =>
  changed.length === 0 ? Effect.fail(new SavedAnswerNotFound({ id })) : Effect.void;

/**
 * Keeps `text` as saved answer `id`'s answer, in the language its letters settle, if any. The same
 * words keep the language they were saved in.
 */
export const editSavedAnswer = (id: number, text: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = new Date(yield* Clock.currentTimeMillis).toISOString();
    const [saved] = yield* sql<{ answer: string; language: string }>`
      SELECT answer_text AS answer, COALESCE(language_code, language) AS language
      FROM qa_memory WHERE id = ${id} AND auto_fill = 1
    `;
    if (saved === undefined) return yield* new SavedAnswerNotFound({ id });
    const same = text === saved.answer;
    const language = same ? saved.language : languageIn(text, saved.language);
    const kept = answerColumns({ text, language }, at);
    const changed = yield* sql`
      UPDATE qa_memory SET ${sql.update(kept)} WHERE id = ${id} AND auto_fill = 1 RETURNING id
    `;
    return yield* changedOne(id, changed);
  });

/** Removes saved answer `id`, so the agent asks again when a form asks its question. */
export const removeSavedAnswer = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const changed = yield* sql`
      DELETE FROM qa_memory WHERE id = ${id} AND auto_fill = 1 RETURNING id
    `;
    yield* changedOne(id, changed);
  });
