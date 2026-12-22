// How long the person was active in an application (ROADMAP, Phase 1 exit test). It keeps one
// length of time for each application, on this computer only, and nothing of what they did.
import { Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

/**
 * Adds `ms` to the active time of `application`, which counts as no change of the application. The
 * Workspace can still be open on one that is gone, whose time is kept for none.
 */
export const addActiveTime = (application: number, ms: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO active_time (application_id, active_ms)
      SELECT id, ${Math.round(ms)} FROM applications WHERE id = ${application}
      ON CONFLICT (application_id) DO UPDATE SET active_ms = active_ms + excluded.active_ms
    `;
  });

/** How long the person was active in `application`, in milliseconds. */
export const activeTimeOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ ms: Schema.Int }),
      execute: (key) => sql`SELECT active_ms AS ms FROM active_time WHERE application_id = ${key}`,
    });
    return Option.match(yield* find(application), { onNone: () => 0, onSome: ({ ms }) => ms });
  });
