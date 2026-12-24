// The file a person added a CV from, kept as it was (ARCHITECTURE §6.1, §7). It has a table of its
// own, so an older build that writes a CV leaves it alone.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // `sent_for` is the mark of the CV as it was when the person last let this file go to employers,
  // or null when ApplyCalm's own PDF goes. `entry_ids_json` lists the profile entries an import
  // found in the file.
  yield* sql`
    CREATE TABLE cv_originals (
      cv_id INTEGER PRIMARY KEY REFERENCES cvs (id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      file TEXT NOT NULL,
      kind TEXT NOT NULL,
      bytes INTEGER NOT NULL,
      digest TEXT NOT NULL,
      has_text INTEGER NOT NULL,
      entry_ids_json TEXT NOT NULL DEFAULT '[]',
      sent_for TEXT
    )
  `;
});
