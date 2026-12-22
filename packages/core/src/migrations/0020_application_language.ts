// The language an application goes out in (ARCHITECTURE §12.5): the posting's, until the person
// picks another. An answer saved from one may be in any language, and qa_memory's own column takes
// only en and ar, so the answer's code stands beside it. An older build reads the column it knows.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE applications ADD COLUMN language TEXT`;
  yield* sql`ALTER TABLE qa_memory ADD COLUMN language_code TEXT`;
});
