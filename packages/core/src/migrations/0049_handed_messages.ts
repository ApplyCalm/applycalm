// By what name the command line tool handed a message over (ARCHITECTURE §9), so that a command
// knows its own among others with the same words. Null for one typed in the app.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE messages ADD COLUMN handed TEXT`;
});
