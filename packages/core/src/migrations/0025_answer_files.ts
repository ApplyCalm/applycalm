// The files that came with the person's answers on question cards. `attachments` asks for a
// message, so they have a table of their own beside it. Their numbers start past any a message's
// file has, as both kinds stand in one folder and the page asks for either by its number.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE answer_files (
      id INTEGER PRIMARY KEY CHECK (id > 1000000000),
      application_id INTEGER NOT NULL REFERENCES applications (id),
      question INTEGER NOT NULL CHECK (question >= 1),
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      bytes INTEGER NOT NULL,
      characters INTEGER NOT NULL DEFAULT 0 CHECK (characters >= 0)
    )
  `;
});
