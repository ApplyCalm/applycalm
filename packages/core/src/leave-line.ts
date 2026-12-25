// Takes an application out of the line of those that wait for the agent (waiting-line.ts), in the
// same step as what ends its wait: settled, asleep, moved out of work or its posting closed.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { changeStatus } from "./runs.ts";

export const leaveLine = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`DELETE FROM waiting_line WHERE application_id = ${application}`;
  });

/**
 * Ends the wait of `application` for a usage limit to reset (limit-waits.ts), as the person settles
 * it. Brought back, it needs them, since nothing goes on with it by itself.
 */
export const leaveReset = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const left = yield* sql`
      DELETE FROM limit_waits WHERE application_id = ${application} RETURNING lapsed
    `;
    if (left.length > 0) yield* changeStatus(application, "needs_you", ["in_progress"]);
  });
