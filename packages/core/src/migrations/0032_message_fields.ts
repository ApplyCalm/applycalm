// The fields of a page the person pointed at for a message (docs/T3_FEATURES.md §3), by what the
// page asks at each and never what it holds. They stay in the message's row, so they are cleared,
// taken back and deleted with it. Null for a message with none.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE messages ADD COLUMN fields TEXT`;
});
