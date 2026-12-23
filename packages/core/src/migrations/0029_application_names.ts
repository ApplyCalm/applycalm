// The name the person gave an application in the sidebar, as a thread is renamed in T3 Code. The
// employer and the role stay in `applications`, which the agent and the guard read.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE thread_state ADD COLUMN name TEXT`;
});
