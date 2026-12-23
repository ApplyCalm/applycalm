// The phones the person allowed to connect (ARCHITECTURE §7).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // No number comes back, so nothing kept for a removed phone meets another one.
  yield* sql`
    CREATE TABLE paired_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_name TEXT NOT NULL,
      public_key BLOB NOT NULL UNIQUE CHECK (length(public_key) = 32),
      last_seen_at TEXT NOT NULL,
      revoked_at TEXT
    )
  `;
});
