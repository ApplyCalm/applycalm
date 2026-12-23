// The employers a person follows, and the jobs read from each one's public job list (ROADMAP,
// Phase 5; ARCHITECTURE §6.4).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // A board is one employer's, however its address writes the letters.
  // `due_at` is the first moment the list may be asked for again, `failed` the misses in a row.
  yield* sql`
    CREATE TABLE followed_employers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      system TEXT NOT NULL,
      board TEXT NOT NULL COLLATE NOCASE,
      name TEXT NOT NULL,
      words TEXT NOT NULL DEFAULT '',
      due_at TEXT NOT NULL,
      read_at TEXT,
      failed INTEGER NOT NULL DEFAULT 0,
      problem TEXT,
      UNIQUE (system, board)
    )
  `;
  // A job keeps its number on the system and never an address, which the app builds itself.
  yield* sql`
    CREATE TABLE employer_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employer_id INTEGER NOT NULL REFERENCES followed_employers (id),
      job TEXT NOT NULL,
      title TEXT NOT NULL,
      place TEXT NOT NULL,
      found_at TEXT NOT NULL,
      state TEXT NOT NULL,
      listed INTEGER NOT NULL DEFAULT 1,
      UNIQUE (employer_id, job)
    )
  `;
});
