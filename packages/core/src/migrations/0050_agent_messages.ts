// The application whose agent wrote a message the person sent on (ARCHITECTURE §3.6), or 0 once that
// one is deleted. Null for the person's own words.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE messages ADD COLUMN written_by INTEGER`;
});
