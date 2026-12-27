// The applications that wait for the reset of a usage limit their last run ended at, each by the
// person's yes for it alone (T3_FEATURES §2). T3 Code keeps a thread's auto-resume the same way: one
// run and its reset time, which any later run ends.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { AT_WORK } from "./applications.ts";
import type { RunEvent } from "./run-events.ts";
import { changeStatus, runsOf, type StoredRun } from "./runs.ts";

type Ended = Extract<RunEvent, { kind: "ended" }>;

/** The end of the last of `runs` at a usage limit, or nothing when it ended another way. */
export function limitEnd(runs: readonly Pick<StoredRun, "events">[]): Ended | undefined {
  // A download that was still coming, or the person's word on a CV, can follow the end.
  const end = runs.at(-1)?.events.findLast((event) => event.kind === "ended");
  return end?.kind === "ended" && end.reason === "usageLimit" ? end : undefined;
}

export interface LimitWait {
  readonly application: number;
  /** When it goes on: at the reset, or as its snooze ends when that is later. */
  readonly dueAt: string;
  /** The run that ended at the limit, which tells this wait from a later one. */
  readonly afterRun: number;
}

const isoNow = Effect.map(Clock.currentTimeMillis, (at) => new Date(at).toISOString());

/** Each wait whose application began a run or joined the line since, was settled, left work or closed. */
const isOver = (sql: SqlClient.SqlClient) => sql`
  application_id NOT IN (
    SELECT a.id FROM applications a
    JOIN limit_waits w ON w.application_id = a.id
    LEFT JOIN thread_state s ON s.application_id = a.id
    WHERE ${sql.in("a.status", AT_WORK)} AND a.posting_closed_at IS NULL
      AND s.settled_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM waiting_line l WHERE l.application_id = a.id)
      AND NOT EXISTS (
        SELECT 1 FROM agent_runs r WHERE r.application_id = a.id AND r.parent_run_id IS NULL
          AND r.id > w.after_run
      )
  )
`;

/** Takes out the waits that are over. It writes only when there is one (waiting-line.ts). */
const dropOver = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const waits = yield* sql`SELECT application_id FROM limit_waits WHERE ${isOver(sql)}`;
  if (waits.length > 0) yield* sql`DELETE FROM limit_waits WHERE ${isOver(sql)}`;
});

/** The applications that wait for a reset, the first to go on first. */
export const limitWaits = Effect.gen(function* () {
  yield* dropOver;
  const sql = yield* SqlClient.SqlClient;
  return yield* sql<LimitWait>`
    SELECT w.application_id AS application,
      MAX(w.due_at, COALESCE(s.snoozed_until, w.due_at)) AS dueAt,
      w.after_run AS afterRun
    FROM limit_waits w LEFT JOIN thread_state s ON s.application_id = w.application_id
    WHERE w.lapsed = 0
    ORDER BY dueAt, w.after_run
  `;
});

export const limitWaitOf = (application: number) =>
  Effect.map(limitWaits, (waits) => waits.find((one) => one.application === application));

/**
 * Whether `application` goes on by itself at a reset, which changes nothing, so a read-only
 * workspace answers it too.
 */
export const goesOnAtReset = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const waits = yield* sql`
      SELECT 1 FROM limit_waits
      WHERE application_id = ${application} AND lapsed = 0 AND NOT (${isOver(sql)})
    `;
    return waits.length > 0;
  });

/** Whether the wait of `application` ended by itself, and nothing was asked of it since. */
export const limitLapsed = (application: number) =>
  Effect.gen(function* () {
    yield* dropOver;
    const sql = yield* SqlClient.SqlClient;
    const lapsed = yield* sql`
      SELECT 1 FROM limit_waits WHERE application_id = ${application} AND lapsed = 1
    `;
    return lapsed.length > 0;
  });

/** Keeps the wait of `application` for the reset at `dueAt` of the limit `afterRun` ended at. */
export const keepWait = ({ application, afterRun, dueAt }: LimitWait, lapsed = false) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO limit_waits ${sql.insert({
        application_id: application,
        after_run: afterRun,
        due_at: dueAt,
        lapsed: lapsed ? 1 : 0,
      })}
      ON CONFLICT(application_id) DO UPDATE SET
        after_run = excluded.after_run, due_at = excluded.due_at, lapsed = excluded.lapsed
    `;
  });

/**
 * Keeps the person's yes to go on with `application` by itself at the reset `run` named, the run
 * their page showed, and answers whether it waits. It does not once a later one began or the reset
 * is over.
 */
export const waitForReset = (application: number, run: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const waiting = Effect.gen(function* () {
      const runs = yield* runsOf(application);
      const dueAt = limitEnd(runs)?.resetsAt;
      if (runs.at(-1)?.id !== run || dueAt === undefined || dueAt <= (yield* isoNow)) return false;
      yield* sql`UPDATE thread_state SET settled_at = NULL WHERE application_id = ${application}`;
      yield* keepWait({ application, afterRun: run, dueAt });
      if ((yield* limitWaitOf(application)) === undefined) return false;
      yield* changeStatus(application, "in_progress", ["needs_you"]);
      return true;
    });
    return yield* sql.withTransaction(waiting);
  });
