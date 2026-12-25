// "Edit from here" on a message of the person's (docs/T3_FEATURES.md §3) is a clear that takes only
// what stands after a place in the feed: a run, and how often its agent had spoken there. A `/clear`
// has no such place, as it takes everything before it. A message sent into a run keeps its own place
// there, as a time can't give it: how often the agent had spoken, and its turn among such messages.
// For one from before, the times are all there is.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE message_clears ADD COLUMN from_run INTEGER`;
  yield* sql`ALTER TABLE message_clears ADD COLUMN from_words INTEGER`;
  yield* sql`ALTER TABLE messages ADD COLUMN steered_words INTEGER`;
  yield* sql`ALTER TABLE messages ADD COLUMN steered_nth INTEGER`;
  yield* sql`
    UPDATE messages SET steered_nth = (
      SELECT COUNT(*) FROM messages other WHERE other.read_run = messages.read_run
        AND (other.steered_at, other.id) <= (messages.steered_at, messages.id)
    ) WHERE steered_at IS NOT NULL
  `;
  const said = sql`
    SELECT word.key FROM agent_runs, json_each(agent_runs.events_json) word
    WHERE agent_runs.id = messages.read_run AND word.value ->> 'kind' = 'agent'
  `;
  yield* sql`
    UPDATE messages SET steered_words = (
      SELECT COUNT(*) FROM (${said}) WHERE key < COALESCE(
        (SELECT MIN(key) FROM (${said} AND word.value ->> 'at' >= messages.steered_at)), key + 1
      )
    ) WHERE steered_at IS NOT NULL
  `;
});
