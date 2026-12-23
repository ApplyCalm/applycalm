// Where the person's /clear stands in an application's feed, and which messages it took from the
// agent (docs/T3_FEATURES.md §3). A message still queued then is not among them, as no turn has
// read it, so each message says so itself.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE message_clears (
      id INTEGER PRIMARY KEY,
      application_id INTEGER NOT NULL REFERENCES applications (id),
      cleared_at TEXT NOT NULL
    )
  `;
  yield* sql`ALTER TABLE messages ADD COLUMN cleared_at TEXT`;
});
