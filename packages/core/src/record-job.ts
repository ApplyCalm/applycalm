// The job a run read, kept for its application with the run's step as one change (ARCHITECTURE
// §3.6).
import { Effect, Scheduler } from "effect";
import { SqlClient } from "effect/sql";
import { type JobRecord, recordJob } from "./applications.ts";
import { addRunEvent } from "./runs.ts";

/**
 * Keeps `job` for application `application` and notes the step, while its run `run` is at work.
 * The run's end, which comes on another connection, comes wholly before or after: the check, the
 * rows and the files are one transaction that no turn of the event loop and no other fiber enters.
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
    const recording = addRunEvent(run, { kind: "step", step: "readJob" }).pipe(
      Effect.andThen(recordJob(workspace, application, job)),
    );
    return yield* sql
      .withTransaction(recording)
      .pipe(Effect.provideService(Scheduler.PreventSchedulerYield, true));
  });
