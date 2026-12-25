// The person's questions beside an application's work, and what they were answered (side-chat.ts).
// No feed, turn or helper reads them. An id is never given twice, so the late end of a question the
// person deleted finds no other.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE side_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      application_id INTEGER NOT NULL REFERENCES applications (id),
      question TEXT NOT NULL,
      agent_json TEXT NOT NULL,
      state TEXT NOT NULL
        CHECK (state IN ('working', 'answered', 'failed', 'stopped', 'appClosed')),
      why TEXT,
      answer TEXT,
      on_site INTEGER NOT NULL DEFAULT 0,
      asked_at TEXT NOT NULL,
      ended_at TEXT
    )
  `;
});
