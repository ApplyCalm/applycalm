// The pictures the person attached to a message in an application's message box
// (docs/T3_FEATURES.md §3). Each one's bytes are a file in the application's folder, named by its
// id here (ARCHITECTURE §6.1). Claude added it while the owner was away (PROGRESS, Questions 68).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE attachments (
      id INTEGER PRIMARY KEY,
      message_id INTEGER NOT NULL REFERENCES messages (id),
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      bytes INTEGER NOT NULL
    )
  `;
});
