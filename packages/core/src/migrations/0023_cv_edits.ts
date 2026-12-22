// The order the person gave a CV's skills on the CVs page (ARCHITECTURE §6.2). A CV from before has
// none, so its skills follow its entries, as they always printed.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE cvs ADD COLUMN skills_json TEXT NOT NULL DEFAULT '[]'`;
});
