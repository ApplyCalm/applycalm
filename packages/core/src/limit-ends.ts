// What the last runs say of the usage limits, so the app still knows of one after it started again.
import { Clock, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { AgentUsed } from "./run-events.ts";

const PAGE = 100;
// No plan counts a limit for longer than a month, so an older end says nothing of one that stands.
const LONGEST_MS = 40 * 24 * 60 * 60_000;

const Row = Schema.Struct({
  id: Schema.Int,
  used: Schema.String,
  startedAt: Schema.String,
  endedAt: Schema.String,
  /** When the usage limit it ended at resets, or null when it did its work. */
  resetsAt: Schema.NullOr(Schema.String),
});
const agentIn = Schema.decodeUnknownOption(Schema.fromJsonString(AgentUsed));

/**
 * The runs that say how an account stands with its limit, the last one to end first: those that
 * ended at the limit with a time, and those that did their work. A helper begins after its run and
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
        SELECT id, used, startedAt, endedAt, note ->> 'resetsAt' AS resetsAt FROM (
          SELECT id, state, started_at AS startedAt, ended_at AS endedAt,
            ${event("agentUsed")} AS used, ${event("ended")} AS note
          FROM agent_runs
          WHERE (ended_at, id) < (${before.endedAt}, ${before.id}) AND ended_at > ${since}
        )
        WHERE used IS NOT NULL AND (
          (note ->> 'reason' = 'usageLimit' AND note ->> 'resetsAt' IS NOT NULL)
          OR (state = 'ended' AND note IS NULL)
        )
        ORDER BY endedAt DESC, id DESC LIMIT ${PAGE}
      `,
    });
    return yield* rows();
  });

/** The last of those runs to end whose agent `counts`, or nothing when none says how it stands. */
export const lastLimitEnd = (counts: (used: AgentUsed) => boolean) =>
  Effect.gen(function* () {
    const since = new Date((yield* Clock.currentTimeMillis) - LONGEST_MS).toISOString();
    // A later time than any run can have ended at.
    let before = { id: 0, endedAt: "9999" };
    for (;;) {
      const rows = yield* page(before, since);
      for (const { used, id: _id, ...end } of rows) {
        // An agent only a newer build knows runs none of this one's.
        const by = Option.getOrUndefined(agentIn(used));
        if (by !== undefined && counts(by)) return { ...end, used: by };
      }
      const last = rows.at(-1);
      if (last === undefined || rows.length < PAGE) return undefined;
      before = last;
    }
  });
