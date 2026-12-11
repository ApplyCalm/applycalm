// The job a run read, kept for its application with the run's step as one change (ARCHITECTURE
// §3.6).
import { Data, Effect, Scheduler } from "effect";
import { SqlClient } from "effect/sql";
import { type JobRecord, recordJob } from "./applications.ts";
import { addRunEvent } from "./runs.ts";

/** A run that is another application's than the one whose job it would record. */
export class RunOfAnotherApplication extends Data.TaggedError("RunOfAnotherApplication")<{
  readonly run: number;
  readonly application: number;
}> {}

/**
 * Keeps `job` for application `application` and notes the step, while its run `run` is at work.
 * The run's end, which comes on another connection, comes wholly before or after: the check, the
 * rows and the files are written in one transaction that no turn of the loop or other fiber enters.
 */
export const recordJobOfRun = (
  workspace: string,
  application: number,
  run: number,
  job: JobRecord,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    // The step checks that the run is at work, before any file is written.
    const recording = Effect.gen(function* () {
      const owner = yield* addRunEvent(run, { kind: "step", step: "readJob" });
      if (owner !== application) return yield* new RunOfAnotherApplication({ run, application });
      return yield* recordJob(workspace, application, job);
    });
    return yield* sql
      .withTransaction(recording)
      .pipe(Effect.provideService(Scheduler.PreventSchedulerYield, true));
  });
