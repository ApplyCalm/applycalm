// What a CV built with the agent holds before the person saves it (ARCHITECTURE §7, step 1).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE cv_drafts (
      part TEXT PRIMARY KEY,
      body TEXT NOT NULL,
      kept_at TEXT NOT NULL
    )
  `;
});
