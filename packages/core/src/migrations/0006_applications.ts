// The person's applications, with the columns of ARCHITECTURE §6.2. The job's company, role and
// place stay empty until the agent reads the job, and the route until it finds the way to apply.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE applications (
      id INTEGER PRIMARY KEY,
      company TEXT,
      role_title TEXT,
      source_url TEXT,
      apply_url TEXT,
      route TEXT CHECK (route IN ('employer_site', 'board_only', 'email')),
      ats_type TEXT,
      status TEXT NOT NULL CHECK (status IN (
        'inbox', 'in_progress', 'needs_you', 'ready', 'applied', 'interview', 'offer', 'archived'
      )),
      cv_id INTEGER REFERENCES cvs (id),
      posting_state TEXT NOT NULL DEFAULT 'unchecked'
        CHECK (posting_state IN ('open', 'closed', 'unchecked')),
      posting_checked_at TEXT,
      posting_closed_at TEXT,
      fit_summary_json TEXT,
      workspace_dir TEXT,
      applied_at TEXT,
      created_at TEXT NOT NULL,
      location TEXT,
      updated_at TEXT NOT NULL
    )
  `;
});
