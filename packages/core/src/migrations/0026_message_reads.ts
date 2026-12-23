// Which run read each of the person's messages, and when, for one sent into a run at work
// (docs/T3_FEATURES.md §3). No run yet means the message is queued. 0 stands for the words a
// search starts from, which no turn is told as new.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE messages ADD COLUMN read_run INTEGER`;
  yield* sql`ALTER TABLE messages ADD COLUMN steered_at TEXT`;
  // A search reads no message, so the runs up to the one that found the page count as none.
  const found = sql`
    SELECT MAX(id) FROM agent_runs
    WHERE application_id = applications.id AND events_json LIKE '%"step":"foundJob"%'
  `;
  yield* sql`
    UPDATE messages SET read_run = 0 WHERE id IN (
      SELECT (SELECT MIN(id) FROM messages WHERE application_id = applications.id)
      FROM applications WHERE source_url IS NULL OR (${found}) IS NOT NULL
    )
  `;
  yield* sql`
    UPDATE messages SET read_run = (
      SELECT MIN(agent_runs.id) FROM agent_runs
      JOIN applications ON applications.id = agent_runs.application_id
      WHERE agent_runs.application_id = messages.application_id
        AND agent_runs.parent_run_id IS NULL AND agent_runs.started_at >= messages.sent_at
        AND applications.source_url IS NOT NULL AND agent_runs.id > COALESCE((${found}), 0)
    ) WHERE read_run IS NULL
  `;
});
