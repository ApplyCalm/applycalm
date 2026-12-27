// How far a list of jobs was read, once ApplyCalm shows more of it by itself (ARCHITECTURE §6.6).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // How many pages the person's last press read, and what stands after them (look-more.ts). A list
  // read before this says nothing of it.
  yield* sql`ALTER TABLE job_looks ADD COLUMN pages_read INTEGER NOT NULL DEFAULT 1`;
  yield* sql`ALTER TABLE job_looks ADD COLUMN goes_on TEXT`;
});
