// "Edit from here" on a message of the person's (docs/T3_FEATURES.md §3) is a clear that takes only
// what stands after a place in the feed: a run, and how often its agent had spoken there. A `/clear`
// has no such place, as it takes everything before it.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE message_clears ADD COLUMN from_run INTEGER`;
  yield* sql`ALTER TABLE message_clears ADD COLUMN from_words INTEGER`;
});
