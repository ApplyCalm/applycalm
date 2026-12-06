// The Codex account, model, effort and speed the person picked for an application (T3_FEATURES
// row 68). No row follows Settings. A null account is the person's own Codex.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE agent_choices (
      application_id INTEGER PRIMARY KEY REFERENCES applications (id),
      account_id TEXT,
      model TEXT,
      effort TEXT,
      service_tier TEXT
    )
  `;
});
