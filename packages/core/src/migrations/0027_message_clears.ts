// Where the person's /clear stands in an application's feed, and which messages it took from the
// agent (docs/T3_FEATURES.md §3). A message still queued then is not among them, as no turn has
// read it, so each message names its clear. The clock can be set back, so a clear keeps its place
// by the last run then and how often that run's agent had spoken.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE message_clears (
      id INTEGER PRIMARY KEY,
      application_id INTEGER NOT NULL REFERENCES applications (id),
      cleared_at TEXT NOT NULL,
      last_run INTEGER NOT NULL,
      agent_words INTEGER NOT NULL
    )
  `;
  yield* sql`ALTER TABLE messages ADD COLUMN clear_id INTEGER`;
});
