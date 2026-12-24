// The browser profile each application's pages open in (ARCHITECTURE §4.1). An application with no
// row is in the default profile. The profiles themselves are in the settings, beside their folders.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE application_profiles (
      application_id INTEGER PRIMARY KEY REFERENCES applications (id) ON DELETE CASCADE,
      profile TEXT NOT NULL
    )
  `;
});
