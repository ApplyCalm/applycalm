// Follow-up reminders: the day the person wants to ask about an application they sent (ROADMAP,
// Phase 5). Only an application that is Applied has one, so each move away from it ends it.
import { Data, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { type ApplicationStatus, statusOf } from "./applications.ts";

/** Whether `text` is a day of the calendar, as 2026-12-31. No time and no zone belong to it. */
const isDay = (text: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const day = new Date(`${text}T00:00:00.000Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text);
};

/** A day of the calendar the person reads at home, whatever time zone they are in by then. */
export const CalendarDay = Schema.String.check(Schema.makeFilter(isDay));

const FollowUp = Schema.Struct({ application: Schema.Int, dueOn: CalendarDay });
export type FollowUp = typeof FollowUp.Type;

/** The person's application is not Applied, so there is nothing to follow up on. */
export class NotApplied extends Data.TaggedError("NotApplied")<{ readonly id: number }> {}

const kept = (toldToo: boolean) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findAll = SqlSchema.findAll({
      Request: Schema.Void,
      Result: FollowUp,
      execute: () => sql`
        SELECT application_id AS application, due_on AS dueOn FROM follow_ups
        ${toldToo ? sql`` : sql`WHERE told = 0`}
        ORDER BY due_on, application_id
      `,
    });
    return yield* findAll(undefined);
  });

/** Every reminder, the one due first at the top. */
export const listFollowUps = kept(true);

const remove = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`DELETE FROM follow_ups WHERE application_id = ${application}`;
  });

const keep = (application: number, dueOn: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const insert = SqlSchema.void({
      Request: FollowUp,
      execute: (row) => sql`
        INSERT INTO follow_ups (application_id, due_on) VALUES (${row.application}, ${row.dueOn})
        ON CONFLICT(application_id) DO UPDATE SET due_on = excluded.due_on, told = 0
        WHERE due_on <> excluded.due_on
      `,
    });
    yield* insert({ application, dueOn });
  });

/**
 * Follows a move of `application` to `status`: Applied starts its reminder on `dueOn`, or none
 * without a day, and any other status ends it. It runs in the transaction of the move.
 */
export const followMove = (
  application: number,
  status: ApplicationStatus,
  dueOn: string | undefined,
) => (status === "applied" && dueOn !== undefined ? keep(application, dueOn) : remove(application));

/** Sets the reminder of `application` to the day `dueOn`, or removes it when that is null. */
export const setFollowUp = (application: number, dueOn: string | null) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const setting = Effect.gen(function* () {
      const status = yield* statusOf(application);
      if (dueOn === null) yield* remove(application);
      else if (status === "applied") yield* keep(application, dueOn);
      else yield* new NotApplied({ id: application });
    });
    yield* sql.withTransaction(setting);
  });

/**
 * Counts each reminder whose day `isDue` as told, so nothing tells of it twice, and answers whose
 * they are, with the first day of those still to tell of.
 */
export const takeDue = (isDue: (dueOn: string) => boolean) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const taking = Effect.gen(function* () {
      const untold = yield* kept(false);
      const due = untold.filter(({ dueOn }) => isDue(dueOn)).map(({ application }) => application);
      if (due.length > 0)
        yield* sql`UPDATE follow_ups SET told = 1 WHERE ${sql.in("application_id", due)}`;
      return { due, next: untold.find(({ dueOn }) => !isDue(dueOn))?.dueOn };
    });
    return yield* sql.withTransaction(taking);
  });
