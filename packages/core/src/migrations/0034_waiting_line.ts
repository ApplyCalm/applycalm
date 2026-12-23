// The applications that wait for the one the agent works on, in the person's order (T3_FEATURES
// §2). `after_run` is the last run each had as it joined, so a later one says its turn came.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE waiting_line (
      application_id INTEGER PRIMARY KEY REFERENCES applications (id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      after_run INTEGER NOT NULL,
      handed_back INTEGER NOT NULL DEFAULT 0,
      asked_json TEXT NOT NULL DEFAULT '{}'
    )
  `;
});
