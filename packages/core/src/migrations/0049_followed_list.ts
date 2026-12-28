// The new jobs of followed employers in a list of found jobs (ARCHITECTURE §6.4 and §6.6): the words
// an employer's public list gives of each, and which look holds them.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // Kept for a new job alone, so a long list of known ones stays small.
  yield* sql`ALTER TABLE employer_jobs ADD COLUMN words TEXT NOT NULL DEFAULT ''`;
  yield* sql`ALTER TABLE job_looks ADD COLUMN follows INTEGER NOT NULL DEFAULT 0`;
});
