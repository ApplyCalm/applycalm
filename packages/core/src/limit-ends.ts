// What the last runs say of the usage limits, so the app still knows of one after it started again.
import { Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { AgentUsed } from "./run-events.ts";

// Enough to find the last run of an account a person uses, without reading every run they made.
const LATEST = 100;

const Row = Schema.Struct({
  used: Schema.String,
  endedAt: Schema.String,
  /** When the usage limit it ended at resets, or null when it did its work. */
  resetsAt: Schema.NullOr(Schema.String),
});
const agentIn = Schema.decodeUnknownOption(Schema.fromJsonString(AgentUsed));

/**
 * The latest runs that say how an account stands with its limit, the newest first: those that ended
 * at the limit with a time, and those that did their work. One that ended early for another reason
 * says nothing, as it may not have reached the AI.
 */
export const limitEnds = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const latest = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Row,
    execute: () => sql`
      SELECT used, ended_at AS endedAt, last ->> 'resetsAt' AS resetsAt FROM (
        SELECT id, state, ended_at, events_json -> '$[#-1]' AS last, (
          SELECT value FROM json_each(events_json)
          WHERE type = 'object' AND value ->> 'kind' = 'agentUsed' LIMIT 1
        ) AS used
        FROM agent_runs WHERE ended_at IS NOT NULL ORDER BY id DESC LIMIT ${LATEST}
      )
      WHERE used IS NOT NULL AND (
        (last ->> 'reason' = 'usageLimit' AND last ->> 'resetsAt' IS NOT NULL)
        OR (state = 'ended' AND last ->> 'kind' <> 'ended')
      )
      ORDER BY id DESC
    `,
  });
  // An agent only a newer build knows runs none of this one's.
  return (yield* latest()).flatMap(({ used, ...end }) =>
    Option.match(agentIn(used), { onNone: () => [], onSome: (by) => [{ ...end, used: by }] }),
  );
});
