// Settling an application the person is done with for now, and waking one that settled or sleeps
// (T3_FEATURES §2), by the rules of T3 Code's ThreadSettlementService.ts.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { AT_WORK } from "./applications.ts";
import { attentionOf } from "./attention.ts";
import { leaveLine, leaveReset } from "./leave-line.ts";
import { ensureApplication } from "./threads.ts";

const DAY = 24 * 60 * 60 * 1000;
const isoAt = (millis: number) => new Date(millis).toISOString();

/**
 * Settles `application`, or brings it back. Its pin and its snooze stay as they were. One brought
 * back has the whole time without activity again before it settles by itself.
 */
export const setSettled = (application: number, settled: boolean) =>
  Effect.gen(function* () {
    yield* ensureApplication(application);
    const sql = yield* SqlClient.SqlClient;
    const at = isoAt(yield* Clock.currentTimeMillis);
    const times = settled
      ? { settled_at: at, unsettled_at: null }
      : { settled_at: null, unsettled_at: at };
    const setting = Effect.gen(function* () {
      yield* sql`
        INSERT INTO thread_state ${sql.insert({ application_id: application, ...times })}
        ON CONFLICT(application_id) DO UPDATE SET
          settled_at = excluded.settled_at, unsettled_at = excluded.unsettled_at
      `;
      if (!settled) return;
      yield* leaveLine(application);
      yield* leaveReset(application);
    });
    yield* sql.withTransaction(setting);
  });

/** Brings `application` back from its snooze or from Settled, and says whether it rested. */
export const wake = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = isoAt(yield* Clock.currentTimeMillis);
    const woken = yield* sql`
      UPDATE thread_state SET settled_at = NULL, snoozed_until = NULL
      WHERE application_id = ${application} AND (settled_at IS NOT NULL OR snoozed_until > ${at})
      RETURNING application_id
    `;
    return woken.length > 0;
  });

/** The applications the person put aside: settled, or snoozed until later. */
export const resting = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const at = isoAt(yield* Clock.currentTimeMillis);
  const rows = yield* sql<{ id: number }>`
    SELECT application_id AS id FROM thread_state
    WHERE settled_at IS NOT NULL OR snoozed_until > ${at}
  `;
  return new Set(rows.map(({ id }) => id));
});

/**
 * The active applications with no activity since `since`: no change, run or message of theirs, no
 * snooze that ended and no return by the person. One pinned, asleep or at work is never among
 * them, nor one that waits for its turn or for a usage limit to reset, nor one whose posting
 * closed, which settled it already.
 */
const quietSince = (since: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ id: number }>`
      SELECT a.id FROM applications a LEFT JOIN thread_state s ON s.application_id = a.id
      WHERE ${sql.in("a.status", AT_WORK)} AND a.posting_closed_at IS NULL
        AND a.updated_at <= ${since} AND s.settled_at IS NULL AND COALESCE(s.pinned, 0) = 0
        AND (s.snoozed_until IS NULL OR s.snoozed_until <= ${since})
        AND (s.unsettled_at IS NULL OR s.unsettled_at <= ${since})
        AND NOT EXISTS (
          SELECT 1 FROM agent_runs r WHERE r.application_id = a.id
            AND (r.state = 'working' OR COALESCE(r.ended_at, r.started_at) > ${since})
        )
        AND a.id NOT IN (SELECT application_id FROM limit_waits WHERE lapsed = 0)
        AND NOT EXISTS (
          SELECT 1 FROM waiting_line w WHERE w.application_id = a.id AND NOT EXISTS (
            SELECT 1 FROM agent_runs r WHERE r.application_id = a.id AND r.id > w.after_run
          )
        )
        AND NOT EXISTS (
          SELECT 1 FROM messages m WHERE m.application_id = a.id AND m.sent_at > ${since}
        )
      ORDER BY a.id
    `;
    return rows.map(({ id }) => id);
  });

/**
 * Settles each application with no activity for `days`, and answers which. One that waits on the
 * person stays, as T3 Code keeps a thread with a request open. A failed run asks for nothing.
 */
export const settleInactive = (days: number) =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const settled: number[] = [];
    for (const id of yield* quietSince(isoAt(now - days * DAY))) {
      const waits = yield* attentionOf(id);
      if (waits !== undefined && waits.kind !== "failed") continue;
      yield* setSettled(id, true);
      settled.push(id);
    }
    return settled;
  });
