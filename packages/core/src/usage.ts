// What the person's AI used, for Settings' Usage page (T3_FEATURES §8). It keeps who, when, which
// model and how much, on this computer only, and nothing of what was asked or answered.
import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { ApplicationStatus } from "./applications.ts";

/** What a turn worked on: an application, or the reading of the person's CVs. */
const Work = Schema.Literals(["application", "cv"]);
const Amount = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0));
const MaybeInt = Schema.NullOr(Schema.Int);

/** The turn that used something: who ran it, and for what. */
export interface UsedTurn {
  /** An id the turn has for this alone. */
  readonly turn: string;
  /** When it started, which is when all of it counts. */
  readonly at: string;
  readonly provider: string;
  /** The account's id in the app, never its address, or null for the person's own. */
  readonly account: string | null;
  /** The application it worked on, or nothing for a reading of CVs. */
  readonly application?: number | undefined;
}

const Counts = {
  /** Empty when neither the tool nor the person named one. */
  model: Schema.String,
  /** Null in each count the tool did not tell. */
  input: MaybeInt,
  cacheRead: MaybeInt,
  cacheWrite: MaybeInt,
  /** All the model wrote, its thinking too. */
  output: MaybeInt,
  reasoning: MaybeInt,
  costUsd: Schema.NullOr(Schema.Number),
  credits: Schema.NullOr(Schema.Number),
  /** Whether the person pays by the token, on an API key of their own. */
  ownKey: Schema.BooleanFromBit,
};
const ModelCounts = Schema.Struct(Counts);
export type ModelCounts = typeof ModelCounts.Type;

/** What one turn used of one model. */
export const UsageRow = Schema.Struct({
  turn: Schema.String,
  at: Schema.String,
  provider: Schema.String,
  account: Schema.NullOr(Schema.String),
  work: Work,
  /** Null for a reading of CVs, and once the application is deleted. */
  application: MaybeInt,
  ...Counts,
});
export type UsageRow = typeof UsageRow.Type;

const DAY = 86_400_000;
const isoAt = (millis: number) => new Date(millis).toISOString();

/** For how many days counts are kept, or null for no end. */
export const usageDays = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ days: number | null }>`SELECT days FROM usage_keeping`;
  return rows[0]?.days ?? null;
});

/**
 * Drops the counts older than the person keeps them, and says whether any went, as `wipeDeleted`
 * then has to take them out of the file written ahead too.
 */
export const dropOldUsage = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const days = yield* usageDays;
  if (days === null) return false;
  const now = yield* Clock.currentTimeMillis;
  const gone = yield* sql`
    DELETE FROM usage_counts WHERE at < ${isoAt(now - days * DAY)} RETURNING turn_id
  `;
  return gone.length > 0;
});

/** Keeps counts for `days` from now on, and drops the older ones at once, as `dropOldUsage` does. */
export const keepUsageFor = (days: number | null) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE usage_keeping SET days = ${days}`;
    return yield* dropOldUsage;
  });

/** Forgets every count, and stops the count of each turn at work. The prices the person set stay. */
export const clearUsage = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DELETE FROM usage_counts`;
});

const addCounts = (turn: UsedTurn, one: ModelCounts) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const work = turn.application === undefined ? "cv" : "application";
    yield* sql`
      INSERT INTO usage_counts (
        turn_id, model, at, provider, account, work, application_id,
        input, cache_read, cache_write, output, reasoning, cost_usd, credits, own_key
      ) VALUES (
        ${turn.turn}, ${one.model}, ${turn.at}, ${turn.provider}, ${turn.account}, ${work},
        (SELECT id FROM applications WHERE id = ${turn.application ?? null}),
        ${one.input}, ${one.cacheRead}, ${one.cacheWrite}, ${one.output}, ${one.reasoning},
        ${one.costUsd}, ${one.credits}, ${one.ownKey ? 1 : 0}
      )
    `;
  });

const UNTOLD = {
  input: null,
  cacheRead: null,
  cacheWrite: null,
  output: null,
  reasoning: null,
  costUsd: null,
  credits: null,
  ownKey: false,
};

/** Counts `turn` from its start on, without a number until its tool tells one. */
export const startUsage = (turn: UsedTurn, model: string) => addCounts(turn, { ...UNTOLD, model });

/**
 * Keeps `counts` as all that `turn` used so far, in place of what was kept of it before. A turn
 * whose counts the person deleted as it worked is counted no more, as each telling holds them all.
 */
export const keepUsage = (turn: UsedTurn, counts: readonly ModelCounts[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    if (counts.length === 0) return;
    yield* sql.withTransaction(
      Effect.gen(function* () {
        const had = yield* sql`
          DELETE FROM usage_counts WHERE turn_id = ${turn.turn} RETURNING turn_id
        `;
        if (had.length === 0) return;
        for (const one of counts) yield* addCounts(turn, one);
      }),
    );
  });

/** What was used from `from` on, the oldest first. */
export const usageFrom = (from: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findAll({
      Request: Schema.String,
      Result: UsageRow,
      execute: (at) => sql`
        SELECT turn_id AS turn, at, provider, account, work, application_id AS application, model,
          input, cache_read AS cacheRead, cache_write AS cacheWrite, output, reasoning,
          cost_usd AS costUsd, credits, own_key AS ownKey
        FROM usage_counts WHERE at >= ${at} ORDER BY at, turn_id, model
      `,
    });
    return yield* find(from);
  });

const WorkedOn = Schema.Struct({
  id: Schema.Int,
  company: Schema.NullOr(Schema.String),
  /** The person's own name for it, else the role. */
  role: Schema.NullOr(Schema.String),
  status: ApplicationStatus,
  /**
   * How long the agent's turns took. Its helpers worked beside them, so they add nothing.
   */
  agentMs: Schema.Int,
});
export type WorkedOn = typeof WorkedOn.Type;

/** The applications something was used for from `from` on, and how long the agent worked on each. */
export const workedOnFrom = (from: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    // After a crash, the next start gives the turn its end and leaves its requests unanswered. A quit
    // saves the same in its own time and nothing tells the two apart, so both last until the last
    // thing saved before that: a little short after a quit, and never days too long.
    const lasted = sql`(
      SELECT CASE WHEN stop IS NULL THEN ended_at ELSE COALESCE((
        SELECT MAX(value ->> 'at') FROM json_each(events_json)
        WHERE key < stop AND value ->> 'answer' IS NOT 'unanswered'
      ), started_at) END
      FROM (
        SELECT MIN(key) AS stop FROM json_each(events_json) WHERE value ->> 'cutOff' IS NOT NULL
      )
    )`;
    const find = SqlSchema.findAll({
      Request: Schema.String,
      Result: WorkedOn,
      execute: (at) => sql`
        WITH included AS (
          SELECT DISTINCT application_id FROM usage_counts WHERE at >= ${at}
        ), totals AS (
          SELECT application_id, CAST(ROUND(
            COALESCE(SUM(MAX(0, julianday(${lasted}) - julianday(started_at))), 0) * ${DAY}
          ) AS INTEGER) AS agentMs
          FROM agent_runs
          WHERE application_id IN (SELECT application_id FROM included)
            AND parent_run_id IS NULL AND started_at >= ${at} AND ended_at IS NOT NULL
          GROUP BY application_id
        )
        SELECT id, company, status, COALESCE(
          (SELECT name FROM thread_state WHERE application_id = applications.id), role_title
        ) AS role, COALESCE(totals.agentMs, 0) AS agentMs
        FROM applications
        LEFT JOIN totals ON totals.application_id = applications.id
        WHERE id IN (SELECT application_id FROM included)
        ORDER BY id
      `,
    });
    return yield* find(from);
  });

/** What one account pays for a million tokens of a model on its API key, in US dollars. */
export const UsagePrice = Schema.Struct({
  provider: Schema.String,
  /** As in the counts, so null for the provider's own. */
  account: Schema.NullOr(Schema.String),
  model: Schema.String,
  input: Amount,
  cacheRead: Amount,
  cacheWrite: Amount,
  output: Amount,
});
export type UsagePrice = typeof UsagePrice.Type;

export const usagePrices = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const find = SqlSchema.findAll({
    Request: Schema.Void,
    Result: UsagePrice,
    execute: () => sql`
      SELECT provider, account, model, input, cache_read AS cacheRead, cache_write AS cacheWrite,
        output
      FROM usage_account_prices ORDER BY provider, model, account
    `,
  });
  return yield* find(undefined);
});

export const dropUsagePrice = (of: Pick<UsagePrice, "provider" | "account" | "model">) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      DELETE FROM usage_account_prices
      WHERE provider = ${of.provider} AND account IS ${of.account} AND model = ${of.model}
    `;
  });

export const setUsagePrice = (price: UsagePrice) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { cacheRead: cache_read, cacheWrite: cache_write, ...rest } = price;
    yield* sql.withTransaction(
      Effect.gen(function* () {
        yield* dropUsagePrice(price);
        const row = { ...rest, cache_read, cache_write };
        yield* sql`INSERT INTO usage_account_prices ${sql.insert(row)}`;
      }),
    );
  });
