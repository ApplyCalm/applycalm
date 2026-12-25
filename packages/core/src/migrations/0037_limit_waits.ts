// The applications the person said may go on by themselves once their AI's usage limit resets
// (T3_FEATURES §2). `after_run` is the run that ended at the limit, so a later one ends the wait.
// One that ended by itself is kept as `lapsed`, so the page can say so also after a restart.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE limit_waits (
      application_id INTEGER PRIMARY KEY REFERENCES applications (id) ON DELETE CASCADE,
      after_run INTEGER NOT NULL,
      due_at TEXT NOT NULL,
      lapsed INTEGER NOT NULL DEFAULT 0
    )
  `;
});
