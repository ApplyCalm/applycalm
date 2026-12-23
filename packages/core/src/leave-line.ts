// Takes an application out of the line of those that wait for the agent (waiting-line.ts), in the
// same step as what ends its wait: settled, asleep, moved out of work or its posting closed.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export const leaveLine = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`DELETE FROM waiting_line WHERE application_id = ${application}`;
  });
