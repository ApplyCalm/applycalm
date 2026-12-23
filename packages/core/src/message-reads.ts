// Which run read each of the person's messages of an application (docs/T3_FEATURES.md §3).
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

/** The run that read a message, or null while it is queued, and when, for one sent into the run. */
export interface MessageRead {
  readonly run: number | null;
  readonly steeredAt: string | null;
}

/** How each message of `application` was read, the first first. */
export const readsOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql<MessageRead>`
      SELECT read_run AS run, steered_at AS steeredAt FROM messages
      WHERE application_id = ${application} ORDER BY id
    `;
  });
