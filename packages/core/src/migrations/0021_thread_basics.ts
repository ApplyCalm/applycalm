// When an application settled, when the person last brought one back, and the highest number a
// deleted one had, which no later one takes (T3_FEATURES §2).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE thread_state ADD COLUMN settled_at TEXT`;
  yield* sql`ALTER TABLE thread_state ADD COLUMN unsettled_at TEXT`;
  yield* sql`CREATE TABLE deleted_applications (last_id INTEGER NOT NULL)`;
  yield* sql`INSERT INTO deleted_applications (last_id) VALUES (0)`;
});
