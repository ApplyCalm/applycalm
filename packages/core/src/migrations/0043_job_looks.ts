// The jobs an agent found on the pages a person asked it to read, in the job search they belong
// to, the sites the person let it read lists on, and what their yes to a job chose (ARCHITECTURE
// §6.6).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // `stage` and `profile`, the browser profile, are of the last page read, and the filters hold
  // the questions still open. `found` counts the new jobs of that page, and `compared` those a
  // comparison went through since, with no page read.
  yield* sql`
    CREATE TABLE job_looks (
      search_id INTEGER PRIMARY KEY REFERENCES saved_searches (id),
      wishes_json TEXT NOT NULL,
      filters_json TEXT NOT NULL,
      stage TEXT NOT NULL,
      problem TEXT,
      resets_at TEXT,
      page_url TEXT,
      page_title TEXT,
      profile TEXT,
      looked_at TEXT,
      ended_at TEXT,
      found INTEGER NOT NULL DEFAULT 0,
      compared INTEGER,
      total INTEGER,
      unlinked INTEGER NOT NULL DEFAULT 0,
      on_page INTEGER NOT NULL DEFAULT 0,
      left_on_page INTEGER NOT NULL DEFAULT 0
    )
  `;
  // The words are the posting's own, as its page showed them, so each quote can be checked.
  yield* sql`
    CREATE TABLE found_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      search_id INTEGER NOT NULL REFERENCES job_looks (search_id),
      address TEXT NOT NULL,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      place TEXT NOT NULL,
      pay TEXT NOT NULL,
      words TEXT NOT NULL,
      wishes_json TEXT NOT NULL,
      facts_json TEXT NOT NULL,
      verdict TEXT,
      fits_json TEXT,
      gap_json TEXT,
      cv_id INTEGER,
      UNIQUE (search_id, address)
    )
  `;
  yield* sql`
    CREATE TABLE list_sites (
      host TEXT PRIMARY KEY,
      agreed_at TEXT NOT NULL
    )
  `;
  // The CV is named by its id alone, as the person may remove it while the application is young.
  yield* sql`
    CREATE TABLE chosen_jobs (
      application_id INTEGER PRIMARY KEY REFERENCES applications (id) ON DELETE CASCADE,
      cv_id INTEGER NOT NULL,
      cv_mark TEXT NOT NULL,
      adjust INTEGER NOT NULL,
      gap TEXT,
      go_on INTEGER NOT NULL,
      waited_for INTEGER
    )
  `;
});
