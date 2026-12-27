// The pages a web search listed for what a person looks for (ARCHITECTURE §6.6), which wait until
// the person has one read.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // The title is the search's until the page is read, and `why` is the agent's own line. `sign_in`
  // says that the page asked for a password when the person had it read.
  yield* sql`
    CREATE TABLE look_pages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      search_id INTEGER NOT NULL REFERENCES job_looks (search_id),
      address TEXT NOT NULL,
      title TEXT NOT NULL,
      why TEXT NOT NULL,
      read_at TEXT,
      jobs INTEGER,
      sign_in INTEGER NOT NULL DEFAULT 0,
      UNIQUE (search_id, address)
    )
  `;
  // Whether the look's last step was a web search, which of its pages it read last, and the wishes
  // its last web search was for, with when that began.
  yield* sql`ALTER TABLE job_looks ADD COLUMN searched INTEGER NOT NULL DEFAULT 0`;
  yield* sql`ALTER TABLE job_looks ADD COLUMN page_id INTEGER`;
  yield* sql`ALTER TABLE job_looks ADD COLUMN searched_for TEXT`;
  yield* sql`ALTER TABLE job_looks ADD COLUMN searched_at TEXT`;
});
