// What an agent schedules for later with ac_schedule_task: how long after the form was sent the
// person hears to follow up, and that the employer's job list can be followed. Both are lines of
// the run's feed, so they go with the application, and the person can undo or leave each.
import { Clock, Data, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { AT_WORK, statusOf } from "./applications.ts";
import { append, atWork, rewriteEvents, runsOf } from "./runs.ts";

/** This turn planned a follow-up already, or the person went back to their usual day. */
export class PlanKept extends Data.TaggedError("PlanKept")<{ readonly usual: boolean }> {}
/** The application's feed says already that its employer can be followed. */
export class FollowTold extends Data.TaggedError("FollowTold")<{ readonly run: number }> {}

/** The application is not at work, so its reminder has its day already or none. */
export class NotAtWork extends Data.TaggedError("NotAtWork")<{ readonly id: number }> {}

/** The runs of the application that run `run`, which is at work, belongs to. */
const beside = (run: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* atWork(run);
    const [row] = yield* sql<{ application: number }>`
      SELECT application_id AS application FROM agent_runs WHERE id = ${run}
    `;
    return row === undefined ? [] : yield* runsOf(row.application);
  });

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** The last follow-up an agent planned for `application`, with the run it did so in. */
const lastPlan = (runs: Effect.Success<ReturnType<typeof runsOf>>) =>
  runs
    .flatMap(({ id, events }) =>
      events.flatMap((event) => (event.kind === "followUpPlan" ? [{ run: id, event }] : [])),
    )
    .at(-1);

/**
 * Plans the follow-up of run `run`'s application `days` days after its form was sent, in place of
 * an earlier turn's plan. Answers with the application.
 */
export const planFollowUp = (run: number, days: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const planning = Effect.gen(function* () {
      const before = lastPlan(yield* beside(run));
      const usual = before?.event.usual === true;
      if (usual || before?.run === run) return yield* new PlanKept({ usual });
      if (before !== undefined)
        yield* rewriteEvents(before.run, (event) =>
          event.kind === "followUpPlan" ? undefined : event,
        );
      return yield* append(run, [{ kind: "followUpPlan", days, at: yield* now }]);
    });
    return yield* sql.withTransaction(planning);
  });

/** How many days after it was sent `application` is to be followed up on, if an agent said. */
export const plannedFollowUp = (application: number) =>
  Effect.map(runsOf(application), (runs) => {
    const plan = lastPlan(runs)?.event;
    return plan === undefined || plan.usual === true ? undefined : plan.days;
  });

/**
 * The person takes their usual day for `application`, which no agent changes again, or with `usual`
 * false the planned one after all. Once the form was sent, the reminder has its day already.
 */
export const chooseFollowUp = (application: number, usual: boolean) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const choosing = Effect.gen(function* () {
      if (!AT_WORK.includes(yield* statusOf(application)))
        yield* new NotAtWork({ id: application });
      const plan = lastPlan(yield* runsOf(application));
      if (plan !== undefined)
        yield* rewriteEvents(plan.run, (event) =>
          event.kind === "followUpPlan"
            ? { kind: event.kind, days: event.days, at: event.at, ...(usual ? { usual } : {}) }
            : event,
        );
    });
    yield* sql.withTransaction(choosing);
  });

/**
 * Tells the person in run `run`'s feed that its employer's job list can be followed, once for its
 * application. Only their press follows it. Answers with the application.
 */
export const tellOfFollowing = (run: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const telling = Effect.gen(function* () {
      const runs = yield* beside(run);
      if (runs.some(({ events }) => events.some(({ kind }) => kind === "followTip")))
        return yield* new FollowTold({ run });
      return yield* append(run, [{ kind: "followTip", at: yield* now }]);
    });
    return yield* sql.withTransaction(telling);
  });
