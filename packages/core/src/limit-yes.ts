// The person's yes to go on with an application at the reset of a usage limit, wherever it is: it
// waits for the reset (limit-waits.ts), then may wait in the line for the agent (waiting-line.ts).
// Each step here is one transaction, so a call-off or the start wins, never both.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { leaveLine } from "./leave-line.ts";
import { keepWait, limitWaits } from "./limit-waits.ts";
import { changeStatus, startRun } from "./runs.ts";
import { waitingLine } from "./waiting-line.ts";

export interface LimitYes {
  readonly application: number;
  /** The run that ended at the limit. */
  readonly afterRun: number;
  /** When it goes on. One in the line has none, as its reset is over. */
  readonly dueAt?: string;
}

const isoNow = Effect.map(Clock.currentTimeMillis, (at) => new Date(at).toISOString());

/** Every yes that still stands. */
export const limitYeses = Effect.gen(function* () {
  const waits: readonly LimitYes[] = yield* limitWaits;
  const lined = (yield* waitingLine).flatMap(({ application, limit }): LimitYes[] =>
    limit === undefined ? [] : [{ application, afterRun: limit }],
  );
  return [...waits, ...lined];
});

export const limitYesOf = (application: number) =>
  Effect.map(limitYeses, (all) => all.find((one) => one.application === application));

/** Takes the yes of `application` away wherever it is, and gives it if there was one. */
const taken = (application: number) =>
  Effect.gen(function* () {
    const yes = yield* limitYesOf(application);
    if (yes === undefined) return undefined;
    const sql = yield* SqlClient.SqlClient;
    yield* sql`DELETE FROM limit_waits WHERE application_id = ${application}`;
    if (yes.dueAt === undefined) yield* leaveLine(application);
    yield* changeStatus(application, "needs_you", ["in_progress"]);
    return yes;
  });

/** The person calls it off. The turn of `application` stays due. */
export const endYes = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql.withTransaction(taken(application));
  });

/**
 * Ends the yes that followed `afterRun`, as it can't be kept, and answers whether it still stood.
 * The application needs the person then, and keeps why until something is asked of it.
 */
export const lapseYes = (application: number, afterRun: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const lapsing = Effect.gen(function* () {
      if ((yield* limitYesOf(application))?.afterRun !== afterRun) return false;
      const yes = yield* taken(application);
      yield* keepWait({ application, afterRun, dueAt: yes?.dueAt ?? (yield* isoNow) }, true);
      return true;
    });
    return yield* sql.withTransaction(lapsing);
  });

/** Starts the run the yes that followed `afterRun` is for, or nothing once it stands no more. */
export const startAtReset = (application: number, afterRun: number, harness: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const starting = Effect.gen(function* () {
      const yes = yield* limitYesOf(application);
      if (yes?.afterRun !== afterRun) return undefined;
      if (yes.dueAt !== undefined && yes.dueAt > (yield* isoNow)) return undefined;
      return yield* startRun(application, harness);
    });
    return yield* sql.withTransaction(starting);
  });
