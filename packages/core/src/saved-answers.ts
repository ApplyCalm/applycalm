// The Saved answers page's store (PRD, Screens: "Searchable, editable, deletable"): the answers the
// person saved on question cards, which they read, change and remove. The agent's lookup reads the
// same rows (questions.ts). Claude chose these while the owner was away (PROGRESS, Questions 17).
import { Clock, Data, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { languageOf } from "./questions.ts";

/** No saved answer has this id, as when the person removed it in another window. */
export class SavedAnswerNotFound extends Data.TaggedError("SavedAnswerNotFound")<{
  readonly id: number;
}> {}

const ListedAnswer = Schema.Struct({
  id: Schema.Int,
  question: Schema.String,
  answer: Schema.String,
  language: Schema.Literals(["en", "ar"]),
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
      SELECT id, question_canonical AS question, answer_text AS answer, language,
        updated_at AS updatedAt
      FROM qa_memory WHERE auto_fill = 1 ORDER BY updated_at DESC, id DESC
    `,
  });
  return yield* findAll(undefined);
});

/** Fails with SavedAnswerNotFound when the statement `changed` no row of saved answer `id`. */
const changedOne = (id: number, changed: readonly unknown[]) =>
  changed.length === 0 ? Effect.fail(new SavedAnswerNotFound({ id })) : Effect.void;

/** Keeps `text` as saved answer `id`'s answer, in the language of its letters. */
export const editSavedAnswer = (id: number, text: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = new Date(yield* Clock.currentTimeMillis).toISOString();
    const kept = { answer_text: text, language: languageOf(text), updated_at: at };
    const changed = yield* sql`
      UPDATE qa_memory SET ${sql.update(kept)} WHERE id = ${id} AND auto_fill = 1 RETURNING id
    `;
    yield* changedOne(id, changed);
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
