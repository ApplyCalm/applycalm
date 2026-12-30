// When the person's applications went out, for the goal of a week (DESIGN.md, A goal for the week).
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { ApplicationStatus, AT_WORK } from "./applications.ts";

const Marked = Schema.Struct({ id: Schema.Int, at: Schema.String, status: ApplicationStatus });
type Marked = typeof Marked.Type;

/** The statuses before an application is sent. */
const UNSENT: readonly ApplicationStatus[] = ["inbox", ...AT_WORK];

/** The first move of each application to Applied after it was last unsent, by its id. */
function firstApplied(moves: readonly Marked[]): ReadonlyMap<number, string | undefined> {
  const first = new Map<number, string | undefined>();
  for (const { id, status, at } of moves)
    if (UNSENT.includes(status)) first.set(id, undefined);
    else if (status === "applied") first.set(id, first.get(id) ?? at);
  return first;
}

/**
 * When each application that was sent went out, by its id. One the person took back to work or to
 * the Inbox was not sent, though it keeps the day. A move back to Applied from a later status sends
 * nothing.
 */
export const sentTimes = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const marked = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Marked,
    execute: () => sql`
      SELECT id, applied_at AS at, status FROM applications WHERE applied_at IS NOT NULL
    `,
  });
  const moved = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Marked,
    execute: () => sql`
      SELECT application_id AS id, moved_at AS at, status FROM status_moves ORDER BY id
    `,
  });
  const first = firstApplied(yield* moved(undefined));
  const sent = new Map<number, string>();
  for (const { id, at, status } of yield* marked(undefined)) {
    // One from before the moves were kept has its day alone.
    const went = first.has(id) ? first.get(id) : at;
    if (went !== undefined && !UNSENT.includes(status)) sent.set(id, went);
  }
  return sent;
});
