// Saved searches, the named groups that hold applications (T3_FEATURES §1). The link is a
// column of thread_state, so an application is in one search at most.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // No number comes back, so an address or a folded group kept for a removed search meets no other.
  yield* sql`
    CREATE TABLE saved_searches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      position INTEGER NOT NULL
    )
  `;
  // The agent a search's new applications start with, in the columns of agent_choices.
  yield* sql`
    CREATE TABLE search_agents (
      search_id INTEGER PRIMARY KEY REFERENCES saved_searches (id),
      account_id TEXT,
      model TEXT,
      effort TEXT,
      service_tier TEXT,
      opencode_model TEXT,
      pi_model TEXT,
      cli_model TEXT
    )
  `;
  yield* sql`ALTER TABLE thread_state ADD COLUMN search_id INTEGER REFERENCES saved_searches (id)`;
});
