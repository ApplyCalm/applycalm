// What a search keeps so its lists can be looked at again (ARCHITECTURE §6.6): the pages the person
// opened by themselves, which jobs they have seen or said no to, and where else a job is listed.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // When it came into the list, empty for one from before anyone noted it, and when the person
  // said no to it.
  yield* sql`ALTER TABLE found_jobs ADD COLUMN found_at TEXT NOT NULL DEFAULT ''`;
  yield* sql`ALTER TABLE found_jobs ADD COLUMN said_no_at TEXT`;
  // The other addresses a job of the list was met at.
  yield* sql`
    CREATE TABLE job_places (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id INTEGER NOT NULL REFERENCES found_jobs (id),
      search_id INTEGER NOT NULL REFERENCES job_looks (search_id),
      address TEXT NOT NULL,
      found_at TEXT NOT NULL,
      UNIQUE (search_id, address)
    )
  `;
  // When the person had the list in view last, and as its last look began. Then which page of how
  // many that look is at, and when it was pressed for, or null where it was no look again.
  yield* sql`ALTER TABLE job_looks ADD COLUMN seen_at TEXT`;
  yield* sql`ALTER TABLE job_looks ADD COLUMN new_since TEXT`;
  yield* sql`ALTER TABLE job_looks ADD COLUMN again_at INTEGER`;
  yield* sql`ALTER TABLE job_looks ADD COLUMN again_of INTEGER`;
  yield* sql`ALTER TABLE job_looks ADD COLUMN again_from TEXT`;
  // Whether the person opened the page by themselves, and why it was not read when it was last to be.
  yield* sql`ALTER TABLE look_pages ADD COLUMN own INTEGER NOT NULL DEFAULT 0`;
  yield* sql`ALTER TABLE look_pages ADD COLUMN trouble TEXT`;
  // Its browser profile, the address its site led to, how its last reading ended, and when a look
  // last came to it. `done_at` is when the list was last read down to jobs from before.
  yield* sql`ALTER TABLE look_pages ADD COLUMN profile TEXT`;
  yield* sql`ALTER TABLE look_pages ADD COLUMN led_to TEXT`;
  yield* sql`ALTER TABLE look_pages ADD COLUMN goes_on TEXT`;
  yield* sql`ALTER TABLE look_pages ADD COLUMN noted_at TEXT`;
  yield* sql`ALTER TABLE look_pages ADD COLUMN done_at TEXT`;
  // Only the page read last is known. After "Next page" that is not where its list begins. One that a
  // web search listed since keeps its row, as the page of that search.
  yield* sql`
    INSERT INTO look_pages (search_id, address, title, why, read_at, jobs, own, profile)
    SELECT search_id, page_url, COALESCE(NULLIF(page_title, ''), page_url), '', looked_at, on_page,
      1, profile
    FROM job_looks
    WHERE page_url IS NOT NULL AND page_id IS NULL AND on_page > 0 AND pages_read = 1
    ON CONFLICT (search_id, address) DO UPDATE SET
      read_at = excluded.read_at, jobs = excluded.jobs, profile = excluded.profile
      WHERE look_pages.read_at IS NULL
  `;
  yield* sql`
    UPDATE job_looks SET page_id = (
      SELECT p.id FROM look_pages p
      WHERE p.search_id = job_looks.search_id AND p.address = job_looks.page_url
        AND p.read_at = job_looks.looked_at
    )
    WHERE page_id IS NULL
  `;
});
