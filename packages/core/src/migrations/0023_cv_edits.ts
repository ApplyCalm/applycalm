// The order the person gave a CV's skills on the CVs page (ARCHITECTURE §6.2). A CV from before has
// none, so its skills follow its entries, as they always printed. `removed_at` is when the person
// removed a CV an application still names: the row stays for that application alone. The highest
// deleted number stays used, as an old proposal or a fit turn at work may still name it.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE cvs ADD COLUMN skills_json TEXT NOT NULL DEFAULT '[]'`;
  yield* sql`ALTER TABLE cvs ADD COLUMN removed_at TEXT`;
  yield* sql`CREATE TABLE deleted_cvs (last_id INTEGER NOT NULL)`;
  yield* sql`INSERT INTO deleted_cvs (last_id) VALUES (0)`;
});
