// The profile and its entries, with the columns of ARCHITECTURE §6.2.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // One person keeps one profile, so its id is always 1.
  yield* sql`
    CREATE TABLE candidate_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      full_name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      location TEXT,
      links_json TEXT NOT NULL,
      work_auth_json TEXT NOT NULL,
      preferences_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE TABLE experience_items (
      id INTEGER PRIMARY KEY,
      type TEXT NOT NULL
        CHECK (type IN ('role', 'project', 'education', 'certification', 'achievement')),
      org TEXT NOT NULL,
      title TEXT NOT NULL,
      start_date TEXT,
      end_date TEXT,
      verified_bullets_json TEXT NOT NULL,
      skills_json TEXT NOT NULL
    )
  `;
});
