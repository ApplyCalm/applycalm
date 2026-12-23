// The person's /clear in an application's message box (docs/T3_FEATURES.md §3). Every turn starts
// a new session of its agent and is told the person's messages again, so a fresh session is one
// told none from before. What the runs keep, as a confirmed site, an answer or a held form, stays.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { statusOf } from "./applications.ts";
import { tellable, whole } from "./messages.ts";
import { runsOf } from "./runs.ts";

/** When the person cleared the words of `application`, the first first. */
export const clearsOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ at: string }>`
      SELECT cleared_at AS at FROM message_clears WHERE application_id = ${application} ORDER BY id
    `;
    return rows.map(({ at }) => at);
  });

/** What the agent wrote about `application` since the person's last clear, the first first. */
export const agentWords = (application: number) =>
  Effect.gen(function* () {
    const last = (yield* clearsOf(application)).at(-1);
    return (yield* runsOf(application))
      .flatMap((run) => run.events)
      .flatMap((event) =>
        event.kind === "agent" && (last === undefined || event.at > last) ? [event] : [],
      );
  });

/** Whether anything was said about `application` since the last clear. A queued message was not. */
export const canClear = (application: number) =>
  Effect.gen(function* () {
    const read = (yield* tellable(application)).some(({ run }) => run !== null);
    return read || (yield* agentWords(application)).length > 0;
  });

/**
 * Keeps what was said about `application` so far from every later turn, and says whether there was
 * anything. The feed shows it all, with a line where it was cleared.
 */
export const clearWords = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const clearing = Effect.gen(function* () {
      yield* statusOf(application);
      if (!(yield* canClear(application))) return false;
      const at = new Date(yield* Clock.currentTimeMillis).toISOString();
      yield* sql`
        INSERT INTO message_clears ${sql.insert({ application_id: application, cleared_at: at })}
      `;
      yield* sql`
        UPDATE messages SET cleared_at = ${at}
        WHERE application_id = ${application} AND read_run IS NOT NULL AND cleared_at IS NULL
      `;
      return true;
    });
    return yield* whole(clearing);
  });
