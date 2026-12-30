// What the last runs say of the usage limits, so the app still knows of one after it started again.
import { Clock, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { AgentUsed } from "./run-events.ts";

// Few at a time, as the events of each are read and the first ones mostly say it.
const PAGE = 25;
// No plan counts a limit for longer than a month, so an older end says nothing of one that stands.
const LONGEST_MS = 40 * 24 * 60 * 60_000;

const Row = Schema.Struct({
  id: Schema.Int,
  used: Schema.NullOr(Schema.String),
  startedAt: Schema.String,
  endedAt: Schema.String,
  /** Whether it ended at a usage limit. Any other did its work. */
  atLimit: Schema.BooleanFromBit,
  /** When that limit resets, or null when the agent did not say. */
  resetsAt: Schema.NullOr(Schema.String),
  /** Whether it says how the account stands. */
  says: Schema.BooleanFromBit,
});
/** How the account of a run stood with its limit as that run ended. */
interface LimitEnd extends Pick<typeof Row.Type, "startedAt" | "endedAt" | "atLimit" | "resetsAt"> {
  readonly used: AgentUsed;
}
const agentIn = Schema.decodeUnknownOption(Schema.fromJsonString(AgentUsed));

/**
 * The runs before `before`, the last one to end first. Two kinds say how an account stands with its
 * limit: those that ended at the limit, and those that did their work. A helper begins after its run and
 * can end before it, so they are read by when they ended. One that ended early for another reason
 * says nothing, as it may not have reached the AI. A download can follow the end in a run's events.
 */
const page = (before: { readonly id: number; readonly endedAt: string }, since: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const event = (kind: string) => sql`(
      SELECT value FROM json_each(events_json)
      WHERE type = 'object' AND value ->> 'kind' = ${kind} LIMIT 1
    )`;
    const rows = SqlSchema.findAll({
      Request: Schema.Void,
      Result: Row,
      execute: () => sql`
        SELECT id, used, startedAt, endedAt, note IS NOT NULL AS atLimit,
          note ->> 'resetsAt' AS resetsAt,
          used IS NOT NULL AND (
            note ->> 'reason' IS 'usageLimit' OR (state = 'ended' AND note IS NULL)
          ) AS says
        FROM (
          SELECT id, state, started_at AS startedAt, ended_at AS endedAt,
            ${event("agentUsed")} AS used, ${event("ended")} AS note
          FROM agent_runs
          WHERE id IN (
            SELECT id FROM agent_runs
            WHERE (ended_at, id) < (${before.endedAt}, ${before.id}) AND ended_at > ${since}
            ORDER BY ended_at DESC, id DESC LIMIT ${PAGE}
          )
        )
        ORDER BY endedAt DESC, id DESC
      `,
    });
    return yield* rows();
  });

/**
 * The last of those runs to end whose agent `counts`, or nothing when none says how it stands. One
 * that did its work says so of a limit only if it began after that. An end at a limit whose time the
 * agent did not say is left out. With `untimedMs` it counts too, and only the runs that ended in
 * that time are read.
 */
export const lastLimitEnd = (counts: (used: AgentUsed) => boolean, untimedMs?: number) =>
  Effect.gen(function* () {
    const longest = untimedMs ?? LONGEST_MS;
    const since = new Date((yield* Clock.currentTimeMillis) - longest).toISOString();
    // A later time than any run can have ended at.
    let before = { id: 0, endedAt: "9999" };
    // Of those that did their work, the one that began last.
    let worked: LimitEnd | undefined;
    for (;;) {
      const rows = yield* page(before, since);
      for (const { used, id: _id, says, ...end } of rows) {
        if (!says || (end.atLimit && end.resetsAt === null && untimedMs === undefined)) continue;
        // An agent only a newer build knows runs none of this one's.
        const by = Option.getOrUndefined(agentIn(used));
        if (by === undefined || !counts(by)) continue;
        if (end.atLimit)
          return worked !== undefined && worked.startedAt >= end.endedAt
            ? worked
            : { ...end, used: by };
        if (worked === undefined || end.startedAt > worked.startedAt) worked = { ...end, used: by };
      }
      const last = rows.at(-1);
      // No limit before that one began stands any more.
      const over = worked !== undefined && last !== undefined && last.endedAt < worked.startedAt;
      if (last === undefined || rows.length < PAGE || over) return worked;
      before = last;
    }
  });
