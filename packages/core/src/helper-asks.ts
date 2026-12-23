// The person's yes or no to a helper on a provider that has nothing of the application yet
// (ARCHITECTURE §3.7). A yes holds for the application, as their pick of its agent does.
import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { asksFor, type HelperEvents, isYes } from "./helper-events.ts";
import { stopHelperRun } from "./helpers.ts";
import { SavedEventsJson } from "./run-events.ts";
import { rewrite, RunState } from "./runs.ts";

const Row = Schema.Struct({ id: Schema.Int, state: RunState, events: SavedEventsJson });

const helperRows = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Row,
      execute: (key) => sql`
        SELECT id, state, events_json AS events FROM agent_runs
        WHERE application_id = ${key} AND parent_run_id IS NOT NULL ORDER BY id
      `,
    });
    return yield* find(application);
  });

/** Whom the helpers of `application` may tell, as the person agreed or asked themselves. */
export const agreedTo = (application: number) =>
  Effect.map(helperRows(application), (rows) => [
    ...new Set(rows.flatMap(({ events }) => events.flatMap((one) => (isYes(one) ? [one.to] : [])))),
  ]);

/**
 * Keeps the person's yes to the one that helper `helper` waits to tell, and answers every helper of
 * `application` that may start with it. A helper that asks no more has none.
 */
export const agreeTo = (application: number, helper: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = new Date(yield* Clock.currentTimeMillis).toISOString();
    const agreeing = Effect.gen(function* () {
      const asking = (yield* helperRows(application)).flatMap(({ id, state, events }) => {
        const to = state === "working" ? asksFor(events) : undefined;
        return to === undefined ? [] : [{ id, to }];
      });
      const to = asking.find(({ id }) => id === helper)?.to;
      const agreed = asking.filter((one) => one.to === to);
      const yes: HelperEvents = to === undefined ? [] : [{ kind: "helperAgreed", to, at }];
      for (const { id } of agreed) yield* rewrite(id, (saved) => [...saved, ...yes]);
      return agreed.map(({ id }) => id);
    });
    return yield* sql.withTransaction(agreeing);
  });

/** Ends helper `helper` with the person's no, while it still asks. Answers whether it did. */
export const declineHelper = (application: number, helper: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const declining = Effect.gen(function* () {
      const row = (yield* helperRows(application)).find(({ id }) => id === helper);
      if (row?.state !== "working" || asksFor(row.events) === undefined) return false;
      yield* stopHelperRun(helper, "declined");
      return true;
    });
    return yield* sql.withTransaction(declining);
  });
