// What the approved profile screen shows and §6.2 first left out, as the owner chose on 2026-12-02.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE candidate_profile ADD COLUMN headline TEXT`;
  yield* sql`ALTER TABLE candidate_profile ADD COLUMN notice TEXT`;
  yield* sql`ALTER TABLE candidate_profile ADD COLUMN languages_json TEXT NOT NULL DEFAULT '[]'`;
});
