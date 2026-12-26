// The line of applications that wait for the one the agent works on (T3_FEATURES §2), kept so a
// restart loses no place in it. T3 Code keeps a thread's queued runs in the same way: each has a
// position, and a move names the run it goes before.
import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { AgentChoice } from "./agent-choices.ts";
import { AT_WORK } from "./applications.ts";
import { limitWaitOf } from "./limit-waits.ts";
import { changeStatus, startRun } from "./runs.ts";
import { wake } from "./settle.ts";

/** What the page showed as the person asked for the turn, which it starts with. */
const Asked = Schema.Struct({
  /** The agent a new job was sent with, for its first turn. */
  chosen: Schema.optionalKey(AgentChoice),
  /** The model the person agreed to send a search's words to. */
  searchModel: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** The account of it they agreed to, null for the provider's own. */
  searchAccount: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** The paired phone that asked. An entry without one is the person's at the computer. */
  phone: Schema.optionalKey(
    Schema.Struct({
      id: Schema.Int,
      /** It pressed Try again, whose turn takes no tab from the person. */
      again: Schema.optionalKey(Schema.Literal(true)),
    }),
  ),
  /**
   * The run that ended at a usage limit, where the person said yes to go on at its reset. The yes
   * is for that agent and account alone, so the turn asks for both again as it starts.
   */
  limit: Schema.optionalKey(Schema.Int),
});
type Asked = typeof Asked.Type;

export interface Waiting extends Asked {
  readonly application: number;
  /** Whether the person gave the tab back, which the turn is told. */
  readonly handedBack: boolean;
}

export interface Joins extends Asked {
  /** Before every other entry, as an answer of the person's is. The end without it. */
  readonly front?: boolean;
  readonly handedBack?: boolean;
}

const Row = Schema.Struct({
  application: Schema.Int,
  handedBack: Schema.Int,
  asked: Schema.fromJsonString(Asked),
});
const askedJson = Schema.encodeSync(Schema.fromJsonString(Asked));

/** The applications in the line, less each whose turn began or which rests, left work or closed. */
const stillWaiting = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const at = new Date(yield* Clock.currentTimeMillis).toISOString();
  return sql`
    SELECT a.id FROM applications a
    JOIN waiting_line w ON w.application_id = a.id
    LEFT JOIN thread_state s ON s.application_id = a.id
    WHERE ${sql.in("a.status", AT_WORK)} AND a.posting_closed_at IS NULL
      AND s.settled_at IS NULL AND (s.snoozed_until IS NULL OR s.snoozed_until <= ${at})
      AND NOT EXISTS (
        SELECT 1 FROM agent_runs r WHERE r.application_id = a.id AND r.id > w.after_run
      )
  `;
});

/**
 * Takes out each entry whose wait is over. It writes only when there is one, so the line can be
 * read while another connection holds a write.
 */
const dropDone = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const done = sql`application_id NOT IN (${yield* stillWaiting})`;
  const entries = yield* sql`SELECT application_id FROM waiting_line WHERE ${done}`;
  if (entries.length > 0) yield* sql`DELETE FROM waiting_line WHERE ${done}`;
});

/** The line, the next to start first. */
export const waitingLine = Effect.gen(function* () {
  yield* dropDone;
  const sql = yield* SqlClient.SqlClient;
  const list = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Row,
    execute: () => sql`
      SELECT application_id AS application, handed_back AS handedBack, asked_json AS asked
      FROM waiting_line ORDER BY position
    `,
  });
  return (yield* list()).map(({ application, handedBack, asked }): Waiting => ({
    application,
    handedBack: handedBack !== 0,
    ...asked,
  }));
});

/**
 * What an entry keeps once `given` is asked of it too. The last to ask is who it belongs to, so a
 * yes for a reset ends as the person asks for the turn themselves.
 */
function askedAgain(before: Waiting | undefined, { phone, limit, ...given }: Asked): Asked {
  // What a phone agreed to send goes with it, once the person asks at the computer.
  const agreed = before?.phone === undefined || phone !== undefined;
  const said: Asked =
    Object.keys(given).length > 0
      ? given
      : {
          ...(before?.chosen === undefined ? {} : { chosen: before.chosen }),
          ...(agreed && before?.searchModel !== undefined
            ? { searchModel: before.searchModel }
            : {}),
          ...(agreed && before?.searchAccount !== undefined
            ? { searchAccount: before.searchAccount }
            : {}),
        };
  return {
    ...said,
    ...(phone === undefined ? {} : { phone }),
    ...(limit === undefined ? {} : { limit }),
  };
}

/**
 * Puts `application` in the line, awake and in progress as a run that starts makes it. One already
 * in it keeps its place, and a Hand back it had. An app that quits meanwhile keeps all of it or none.
 * A yes for a reset, which `limit` names, moves here with it, and joins nothing once it ended.
 */
export const joinLine = (application: number, { front, handedBack, ...asked }: Joins) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const place = front === true ? sql`MIN(position) - 1` : sql`MAX(position) + 1`;
    const joining = Effect.gen(function* () {
      const before = (yield* waitingLine).find((one) => one.application === application);
      const { limit } = asked;
      if (limit !== undefined && before?.limit !== limit) {
        if ((yield* limitWaitOf(application))?.afterRun !== limit) return;
      }
      yield* wake(application);
      yield* changeStatus(application, "in_progress", ["needs_you"]);
      yield* sql`
        INSERT INTO waiting_line (application_id, position, after_run, handed_back, asked_json)
        VALUES (
          ${application},
          (SELECT COALESCE(${place}, 0) FROM waiting_line),
          (SELECT COALESCE(MAX(id), 0) FROM agent_runs WHERE application_id = ${application}),
          ${handedBack === true ? 1 : 0},
          ${askedJson(askedAgain(before, asked))}
        )
        ON CONFLICT(application_id) DO UPDATE SET
          handed_back = MAX(handed_back, excluded.handed_back),
          asked_json = excluded.asked_json
      `;
    });
    yield* sql.withTransaction(joining);
  });

/**
 * Keeps `asked` on the entry of `application`, as whoever presses Start now on it asks. False means
 * that it left the line since, as the person snoozed or settled it, and nothing changed.
 */
export const askedNow = (application: number, asked: Pick<Asked, "phone">) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const asking = Effect.gen(function* () {
      const before = (yield* waitingLine).find((one) => one.application === application);
      if (before === undefined) return false;
      yield* sql`
        UPDATE waiting_line SET asked_json = ${askedJson(askedAgain(before, asked))}
        WHERE application_id = ${application}
      `;
      return true;
    });
    return yield* sql.withTransaction(asking);
  });

/**
 * Moves `application` to right before the entry `before`, or to the end when it is null. False means
 * that one of the two is not in the line any more, and nothing moved.
 */
export const moveInLine = (application: number, before: number | null) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const moving = Effect.gen(function* () {
      const line = (yield* waitingLine).map((one) => one.application);
      const others = line.filter((one) => one !== application);
      const at = before === null ? others.length : others.indexOf(before);
      if (others.length === line.length || at === -1) return false;
      for (const [position, one] of others.toSpliced(at, 0, application).entries())
        yield* sql`UPDATE waiting_line SET position = ${position} WHERE application_id = ${one}`;
      return true;
    });
    return yield* sql.withTransaction(moving);
  });

/** Whether `application` waits, which changes nothing, so a read-only workspace answers it too. */
export const waitsInLine = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const waiting = yield* sql`
      SELECT 1 FROM waiting_line
      WHERE application_id = ${application} AND application_id IN (${yield* stillWaiting})
    `;
    return waiting.length > 0;
  });

/**
 * Starts the run of `application`, whose turn in the line came, or nothing once it waits no more:
 * the person can settle, snooze or archive it after the line picked it, and a run would undo that.
 */
export const startWaiting = (application: number, harness: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const starting = Effect.gen(function* () {
      return (yield* waitsInLine(application)) ? yield* startRun(application, harness) : undefined;
    });
    return yield* sql.withTransaction(starting);
  });
