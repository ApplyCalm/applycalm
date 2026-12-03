// Each status the person chose for an application, by Mark as applied or "Move to", which the
// record's Activity lists (DESIGN.md, The record of an application; PROGRESS, Questions 16).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE status_moves (
      id INTEGER PRIMARY KEY,
      application_id INTEGER NOT NULL REFERENCES applications (id),
      status TEXT NOT NULL CHECK (status IN (
        'inbox', 'in_progress', 'needs_you', 'ready', 'applied', 'interview', 'offer', 'archived'
      )),
      moved_at TEXT NOT NULL
    )
  `;
});
