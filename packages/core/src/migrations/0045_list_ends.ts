// How far a list of jobs was read, once ApplyCalm shows more of it by itself (ARCHITECTURE §6.6).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // How many pages the person's last press read, and what stands after them (look-more.ts). A list
  // read before this says nothing of it.
  yield* sql`ALTER TABLE job_looks ADD COLUMN pages_read INTEGER NOT NULL DEFAULT 1`;
  yield* sql`ALTER TABLE job_looks ADD COLUMN goes_on TEXT`;
  // Whether a turn read the page last looked at to its end, which nobody noted before.
  yield* sql`ALTER TABLE job_looks ADD COLUMN page_read INTEGER NOT NULL DEFAULT 0`;
  // A yes given before this was for one page alone, so the site's card asks once more.
  yield* sql`DELETE FROM list_sites`;
});
