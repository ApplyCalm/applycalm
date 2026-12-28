// The new jobs of followed employers in a list of found jobs (ARCHITECTURE §6.4 and §6.6): the words
// an employer's public list gives of each, which look holds them, and which jobs the person refused.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // Kept for a new job alone, so a long list of known ones stays small.
  yield* sql`ALTER TABLE employer_jobs ADD COLUMN words TEXT NOT NULL DEFAULT ''`;
  yield* sql`ALTER TABLE job_looks ADD COLUMN follows INTEGER NOT NULL DEFAULT 0`;
  // A job by its employer's place on a system and its id there (job-standing.ts). The no stays once
  // the list or the employer it was said of is gone.
  yield* sql`CREATE TABLE refused_jobs (place TEXT PRIMARY KEY)`;
  yield* sql`
    INSERT INTO refused_jobs (place)
    SELECT e.system || char(10) || lower(e.board) || char(10) || j.job
    FROM employer_jobs j JOIN followed_employers e ON e.id = j.employer_id
    WHERE j.state = 'dismissed'
  `;
  // Its application tells of a started one, for as long as there is one.
  yield* sql`UPDATE employer_jobs SET state = 'new' WHERE state IN ('dismissed', 'started')`;
});
