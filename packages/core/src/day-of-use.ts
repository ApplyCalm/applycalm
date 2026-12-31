// What a stretch of time in this workspace comes to, as numbers alone: applications, searches and
// the agent's turns. It reads what the tables hold anyway, so nothing is noted as the person works.
// The desktop app sends a day of it to ApplyCalm's own server for a person who turned that on.
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import type { RunEndReason } from "./run-events.ts";

type TurnEnd = "done" | "stopped" | "limit" | "signedOut" | "other";

/** What each reason of an end counts as. The work was done where the page or the job ended it. A turn
 * that began on another application is the person's own choice, and `stopped` is an end that nobody
 * chose, as when the app closed or crashed. */
const ENDS: Readonly<Record<RunEndReason, TurnEnd>> = {
  tinyfishKey: "other",
  openCodeSearch: "other",
  openCodeCleanup: "other",
  openCodeFailed: "other",
  openCodeEffort: "other",
  piFailed: "other",
  piEffort: "other",
  piLink: "other",
  cliFailed: "other",
  cliEffort: "other",
  cliMissing: "other",
  cliSignedOut: "signedOut",
  cliLink: "other",
  codexMissing: "other",
  codexVersion: "other",
  signedOut: "signedOut",
  signInLocked: "signedOut",
  serverName: "other",
  homeChanged: "other",
  folderUnusable: "other",
  accountFolderChanged: "other",
  accountRemoved: "other",
  modelNotListed: "other",
  picturesUnsupported: "other",
  excludedCv: "other",
  stopped: "other",
  codexError: "other",
  usageLimit: "limit",
  byPerson: "stopped",
  tookControl: "stopped",
  otherApplication: "stopped",
  postingClosed: "done",
  notPublic: "done",
  tabCrashed: "other",
  noPage: "done",
  noResults: "done",
};
const endOf = (reason: string | null): TurnEnd =>
  reason === null
    ? "done"
    : (Object.entries(ENDS).find(([known]) => known === reason)?.[1] ?? "other");

const Between = Schema.Struct({ from: Schema.String, to: Schema.String });

const Ended = Schema.Struct({
  harness: Schema.String,
  helper: Schema.BooleanFromBit,
  state: Schema.String,
  reason: Schema.NullOr(Schema.String),
});

/** The turns that ended then. A run that began a copy of an application took no time, as no agent ran
 * it, and none ran a helper that asked and got no yes. */
const turnsEnded = (between: typeof Between.Type) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findAll({
      Request: Between,
      Result: Ended,
      execute: ({ from, to }) => sql`
        SELECT harness_id AS harness, parent_run_id IS NOT NULL AS helper, state, (
          SELECT value ->> 'reason' FROM json_each(events_json)
          WHERE value ->> 'kind' = 'ended' ORDER BY key DESC LIMIT 1
        ) AS reason
        FROM agent_runs
        WHERE ended_at >= ${from} AND ended_at < ${to} AND ended_at <> started_at
          AND (
            EXISTS (SELECT 1 FROM json_each(events_json) WHERE value ->> 'kind' = 'helperAgreed')
            OR NOT EXISTS (SELECT 1 FROM json_each(events_json) WHERE value ->> 'kind' = 'helperAsks')
          )
        ORDER BY id
      `,
    });
    return yield* find(between);
  });

const Sums = Schema.Struct({
  started: Schema.Int,
  sent: Schema.Int,
  searches: Schema.Int,
  phone: Schema.BooleanFromBit,
});

/**
 * The use from `from` until `to`, two moments as the tables write them. A saved search keeps only
 * its last run, so one that ran again since is missing. Whether a phone is paired is as of now.
 */
export const useBetween = (from: string, to: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const sum = SqlSchema.findOne({
      Request: Between,
      Result: Sums,
      execute: (day) => sql`
        SELECT
          (SELECT COUNT(*) FROM applications
            WHERE created_at >= ${day.from} AND created_at < ${day.to}) AS started,
          (SELECT COUNT(*) FROM applications
            WHERE applied_at >= ${day.from} AND applied_at < ${day.to}) AS sent,
          (SELECT COUNT(*) FROM job_looks
            WHERE (looked_at >= ${day.from} AND looked_at < ${day.to})
              OR (searched_at >= ${day.from} AND searched_at < ${day.to})) AS searches,
          EXISTS (SELECT 1 FROM paired_devices WHERE revoked_at IS NULL) AS phone
      `,
    });
    const { started, sent, searches, phone } = yield* sum({ from, to });
    const runs = yield* turnsEnded({ from, to });
    const ends = runs
      .filter(({ helper }) => !helper)
      .map(({ state, reason }) =>
        state === "failed" && reason === null ? "other" : endOf(reason),
      );
    const count = (end: TurnEnd) => ends.filter((one) => one === end).length;
    return {
      applications: { started, sent },
      searches,
      /** Each harness whose agent or helper worked then, once. */
      tools: [...new Set(runs.map(({ harness }) => harness))],
      turns: {
        done: count("done"),
        stopped: count("stopped"),
        failed: { limit: count("limit"), signedOut: count("signedOut"), other: count("other") },
      },
      phone,
    };
  });
