// Whether the agent fills the form on the job board an application goes through (owner,
// 2026-12-22). Such an application keeps the route board_only, which an older build knows, so that
// build reads it as one the person sends by hand.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    ALTER TABLE applications ADD COLUMN board_form INTEGER NOT NULL DEFAULT 0
      CHECK (board_form IN (0, 1))
  `;
});
