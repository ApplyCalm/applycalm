// Saved answers can still have an edit on its way when the phone saves another answer.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE saved_answer_ids (last_id INTEGER NOT NULL)`;
  yield* sql`INSERT INTO saved_answer_ids SELECT COALESCE(MAX(id), 0) FROM qa_memory`;
});
