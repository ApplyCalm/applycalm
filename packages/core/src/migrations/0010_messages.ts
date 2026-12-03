// What the person wrote to the agent in an application's message box (docs/T3_FEATURES.md §3), for
// its feed and for every later turn of the application (PROGRESS, Questions 19).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE messages (
      id INTEGER PRIMARY KEY,
      application_id INTEGER NOT NULL REFERENCES applications (id),
      text TEXT NOT NULL,
      sent_at TEXT NOT NULL
    )
  `;
});
