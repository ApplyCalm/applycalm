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

/**
 * The reader of the words an application starts from that the agent suggested and the person added.
 * They are no message of the person's, so only the search for its job reads them.
 */
const SUGGESTED = -1;
/** The same where the agent was one outside ApplyCalm. */
const SUGGESTED_OUTSIDE = -3;

/** The reader of a message no turn had read as the person set it aside (message-rewind.ts). */
export const SET_ASIDE = -2;

/** Who suggested a job: the agent of another application, or one outside ApplyCalm. */
export type Suggester = "inside" | "outside";

/** Keeps `message` as such words, which came from `by`. */
export const markSuggested = (message: number, by: Suggester) =>
  Effect.flatMap(SqlClient.SqlClient, (sql) => {
    const reader = by === "outside" ? SUGGESTED_OUTSIDE : SUGGESTED;
    return sql`UPDATE messages SET read_run = ${reader} WHERE id = ${message}`;
  });

/** Whether a row of `messages` is the person's own, as SQL. */
export const isPersons = (sql: SqlClient.SqlClient) =>
  sql`(read_run IS NULL OR read_run NOT IN (${SUGGESTED}, ${SUGGESTED_OUTSIDE}))`;

/** When the person added `application`, which an agent suggested, or undefined. */
export const suggestedAt = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ at: string }>`
      SELECT sent_at AS at FROM messages
      WHERE application_id = ${application} AND read_run IN (${SUGGESTED}, ${SUGGESTED_OUTSIDE})
    `;
    return rows[0]?.at;
  });

/** Whether the agent that suggested `application` was one outside ApplyCalm. */
export const suggestedOutside = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql`
      SELECT 1 FROM messages
      WHERE application_id = ${application} AND read_run = ${SUGGESTED_OUTSIDE}
    `;
    return rows.length > 0;
  });

/** The columns of `messages` a `MessageRead` comes from. */
export const readColumns = (sql: SqlClient.SqlClient) =>
  sql`read_run AS run, steered_at AS steeredAt, clear_id AS clear`;

/**
 * A `MessageRead` with the place of a message sent into its run, or nulls: how often the agent had
 * spoken by then, and its turn among such messages. Its feed and "Edit from here" go by it
 * (message-rewind.ts).
 */
export const ShownRead = Schema.Struct({
  ...MessageRead.fields,
  words: Schema.NullOr(Schema.Int),
  nth: Schema.NullOr(Schema.Int),
});

/** The columns of `messages` a `ShownRead` comes from. */
export const shownColumns = (sql: SqlClient.SqlClient) =>
  sql`${readColumns(sql)}, steered_words AS words, steered_nth AS nth`;

/** Whether no "Edit from here" set aside the row `m` of `messages`, as SQL. */
export const isKept = (sql: SqlClient.SqlClient) => sql`NOT EXISTS (
  SELECT 1 FROM message_clears c WHERE c.id = m.clear_id AND c.from_run IS NOT NULL
)`;

/**
 * What became of `message`, as its feed shows it. A queued one gives the number it is changed or
 * taken back by. One read gives its run, with when and where, if it was sent into it, and the clear
 * that took it or the number it can be edited from by (message-rewind.ts).
 */
export const shownRead = (
  message: number,
  { run, steeredAt, clear, words, nth }: typeof ShownRead.Type,
) => ({
  ...(run === null ? { queued: message } : {}),
  ...(run !== null && run > 0 ? { run } : {}),
  ...(steeredAt === null || words === null || nth === null
    ? {}
    : { steered: { at: steeredAt, words, nth } }),
  ...(clear === null ? {} : { clear }),
  ...(run !== null && clear === null ? { editFrom: message } : {}),
});

/**
 * The clear of `application` that takes a message `run` says it read only now: the first one since
 * that run began or, for a message sent into it, since `steeredAt`, when its agent got it. Null when
 * there is none. The feed puts such a message before a clear of the same moment (live-messages.ts).
 * It stands in an UPDATE of `messages`, whose row it reads: no clear takes what was sent after it.
 */
export const clearOf = (application: number, run: number, steeredAt?: string) =>
  Effect.map(SqlClient.SqlClient, (sql) => {
    const since =
      steeredAt === undefined
        ? sql`last_run >= ${run}`
        : sql`(last_run > ${run} OR (last_run = ${run} AND cleared_at >= ${steeredAt}))`;
    return sql`(
      SELECT MIN(id) FROM message_clears
      WHERE application_id = ${application} AND cleared_at >= messages.sent_at AND ${since}
    )`;
  });

/** How each message the person sent about `application` was read, the first first. */
export const readsOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: MessageRead,
      execute: (key) => sql`
        SELECT ${readColumns(sql)} FROM messages WHERE application_id = ${key} AND ${isPersons(sql)}
        ORDER BY id
      `,
    });
    return yield* findAll(application);
  });

const Words = Schema.Struct({ id: Schema.Int, text: Schema.String });

/**
 * The message a search for the job of `application` is told: the words it started from, the agent's
 * own too when it suggested the job, or, once the person cleared them, their first message since.
 * Every other message waits for the turn that reads the posting (the owner, 2026-12-08), as one
 * queued before the clear does, and one the agent of another application wrote. Undefined when there
 * is none. `run`, the search at work, still gets the words of a clear made after it began.
 */
export const searchMessage = (application: number, run?: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const clears = sql`
      message_clears c WHERE c.application_id = m.application_id
        ${run === undefined ? sql`` : sql`AND c.last_run < ${run}`}
    `;
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Words,
      execute: (key) => sql`
        SELECT m.id, m.text FROM messages m
        WHERE m.application_id = ${key} AND m.written_by IS NULL
          AND NOT EXISTS (SELECT 1 FROM ${clears} AND c.id = m.clear_id)
          AND NOT (m.read_run IS NULL AND EXISTS (
            SELECT 1 FROM ${clears} AND c.from_run IS NULL AND c.cleared_at >= m.sent_at
          ))
        ORDER BY m.id LIMIT 1
      `,
    });
    return (yield* findAll(application))[0];
  });

/** The words of that message (`searchMessage`). */
export const searchWords = (application: number, run?: number) =>
  Effect.map(searchMessage(application, run), (message) => message?.text);
