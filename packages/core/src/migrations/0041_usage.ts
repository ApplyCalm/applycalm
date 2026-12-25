// What the person's AI used, turn by turn (usage.ts): counts alone, with no word of a prompt, an
// answer or a page. A count outlives its application, so it names it without a reference.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE usage_counts (
      turn_id TEXT NOT NULL,
      model TEXT NOT NULL,
      at TEXT NOT NULL,
      provider TEXT NOT NULL,
      account TEXT,
      work TEXT NOT NULL CHECK (work IN ('application', 'cv')),
      application_id INTEGER,
      input INTEGER,
      cache_read INTEGER,
      cache_write INTEGER,
      output INTEGER,
      reasoning INTEGER,
      cost_usd REAL,
      credits REAL,
      own_key INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (turn_id, model)
    )
  `;
  yield* sql`CREATE INDEX usage_counts_at ON usage_counts (at)`;
  yield* sql`
    CREATE TABLE usage_prices (
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      input REAL NOT NULL,
      cache_read REAL NOT NULL,
      cache_write REAL NOT NULL,
      output REAL NOT NULL,
      PRIMARY KEY (provider, model)
    )
  `;
  // The one row that says for how many days counts are kept, or null for as long as the app is.
  yield* sql`CREATE TABLE usage_keeping (days INTEGER)`;
  yield* sql`INSERT INTO usage_keeping (days) VALUES (92)`;
});
