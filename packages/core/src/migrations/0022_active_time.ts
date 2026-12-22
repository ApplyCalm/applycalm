// How long the person was active in each application, for the record alone (ARCHITECTURE §6.2).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE active_time (
      application_id INTEGER PRIMARY KEY REFERENCES applications (id),
      active_ms INTEGER NOT NULL
    )
  `;
});
