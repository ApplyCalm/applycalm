// Whether the agent asks the person before each step in an application's page (step-modes.ts). Null
// follows Settings, as every application from before does.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE applications ADD COLUMN step_mode TEXT`;
});
