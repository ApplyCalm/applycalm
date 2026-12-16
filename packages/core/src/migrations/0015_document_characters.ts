import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Earlier workspaces hold only pictures. The original file size cannot tell us how much text
// later turns will read from a compressed document.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    ALTER TABLE attachments
    ADD COLUMN characters INTEGER NOT NULL DEFAULT 0 CHECK (characters >= 0)
  `;
});
