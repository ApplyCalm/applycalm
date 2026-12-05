// Thread organization state per application: pin, snooze, settle, and archive (T3_FEATURES §2).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE thread_state (
      application_id INTEGER PRIMARY KEY REFERENCES applications (id),
      pinned INTEGER NOT NULL DEFAULT 0,
      snoozed_until TEXT,
      settled_at TEXT,
      archived_at TEXT
    )
  `;
});
