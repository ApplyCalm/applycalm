// The person's CVs, each built on the one profile, with the columns of ARCHITECTURE §6.2.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE cvs (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      language TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      entry_ids_json TEXT NOT NULL,
      template TEXT NOT NULL,
      last_used_at TEXT,
      updated_at TEXT NOT NULL
    )
  `;
});
