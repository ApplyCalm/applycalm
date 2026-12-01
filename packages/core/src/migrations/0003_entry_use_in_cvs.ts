// The entry form's "use in CVs" choice, which §6.2 first left out, as the owner chose on 2026-12-02.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    ALTER TABLE experience_items
    ADD COLUMN use_in_cvs INTEGER NOT NULL DEFAULT 1 CHECK (use_in_cvs IN (0, 1))
  `;
});
