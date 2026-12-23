// Which run read each of the person's messages of an application (docs/T3_FEATURES.md §3).
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

/**
 * The run that read a message, or null while it is queued, when, for one sent into the run, and
 * the person's clear that took it, for one no later turn is told.
 */
export const MessageRead = Schema.Struct({
  run: Schema.NullOr(Schema.Int),
  steeredAt: Schema.NullOr(Schema.String),
  clear: Schema.NullOr(Schema.Int),
});
export type MessageRead = typeof MessageRead.Type;

/** The columns of `messages` a `MessageRead` comes from. */
export const readColumns = (sql: SqlClient.SqlClient) =>
  sql`read_run AS run, steered_at AS steeredAt, clear_id AS clear`;

/**
 * The clear of `application` that takes a message `run` says it read only now: the first one since
 * that run began or, for a message sent into it, since `steeredAt`, when its agent got it. Null when
 * there is none. The feed puts such a message before a clear of the same moment (live-messages.ts).
 */
export const clearOf = (application: number, run: number, steeredAt?: string) =>
  Effect.map(SqlClient.SqlClient, (sql) => {
    const since =
      steeredAt === undefined
        ? sql`last_run >= ${run}`
        : sql`(last_run > ${run} OR (last_run = ${run} AND cleared_at >= ${steeredAt}))`;
    return sql`(
      SELECT MIN(id) FROM message_clears WHERE application_id = ${application} AND ${since}
    )`;
  });

/** How each message of `application` was read, the first first. */
export const readsOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: MessageRead,
      execute: (key) => sql`
        SELECT ${readColumns(sql)} FROM messages WHERE application_id = ${key} ORDER BY id
      `,
    });
    return yield* findAll(application);
  });

const Words = Schema.Struct({ text: Schema.String, first: Schema.Int, told: Schema.Int });

/**
 * The words a search for the job of `application` may be told: those it started from or, once the
 * person cleared them, every message since. Undefined when none is left. `run`, the search at work,
 * still gets the words of a clear made after it began.
 */
export const searchWords = (application: number, run?: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Words,
      execute: (key) => sql`
        SELECT m.text, m.id = MIN(m.id) OVER () AS first,
               c.id IS NULL OR c.last_run >= ${run ?? null} IS TRUE AS told
        FROM messages m LEFT JOIN message_clears c ON c.id = m.clear_id
        WHERE m.application_id = ${key} ORDER BY m.id
      `,
    });
    const told = (yield* findAll(application)).filter((message) => message.told === 1);
    if (told[0]?.first === 1) return told[0].text;
    return told.length === 0 ? undefined : told.map(({ text }) => text).join("\n");
  });
