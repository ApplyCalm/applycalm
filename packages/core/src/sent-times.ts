// When the person's applications went out, for the goal of a week (DESIGN.md, A goal for the week).
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { SENT } from "./postings.ts";

const Sent = Schema.Struct({ id: Schema.Int, at: Schema.String });

/**
 * When each application that was sent last moved to Applied, by its id. One the person took back to
 * work was not sent, though it keeps the day. An archived one counts by where it stood before.
 */
export const sentTimes = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const findAll = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Sent,
    execute: () => sql`
      SELECT id, applied_at AS at FROM applications
      WHERE applied_at IS NOT NULL AND CASE status
        WHEN 'archived' THEN (
          SELECT status FROM status_moves
          WHERE application_id = applications.id AND status <> 'archived'
          ORDER BY id DESC LIMIT 1
        )
        ELSE status
      END IN ${sql.in(SENT)}
    `,
  });
  return new Map((yield* findAll(undefined)).map(({ id, at }) => [id, at]));
});
