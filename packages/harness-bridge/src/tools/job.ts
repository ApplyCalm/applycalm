// The tool that keeps the job an application is for (ARCHITECTURE §3.6). A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import { JobRecord, recordJob } from "@applycalm/core/applications";
import { addRunEvent, atWork } from "@applycalm/core/runs";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { SqlClient } from "effect/sql";

// It changes the application, so it is not read-only. Codex asks, and ApplyCalm allows its own server.
const JobRecordTool = Tool.make("ac_job_record", {
  description:
    "Keep the job this application is for, once you have read its posting: the company, the role, the posting's text as you read it, and the fit, the strengths of the person's profile that match the job and its real gaps, each one short line in the person's language, at most 12 of each. Leave the CV to propose out of the fit. Call it again when you learn more about the job: each call replaces the one before.",
  parameters: JobRecord,
  success: Schema.Struct({ saved: Schema.Literal(true) }),
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

export const JobToolkit = Toolkit.make(JobRecordTool);

const SAVED: { readonly saved: true } = { saved: true };

/**
 * The handler for application `id`'s run `run`, whose folder is made in `workspace`, on the SQLite
 * file the server opened. The run's feed shows that the job was read. A record that fails for any
 * reason, such as an application that is gone or a run that ended first, is a defect.
 */
export const jobHandlers = (workspace: string, id: number, run: number) =>
  JobToolkit.toLayer(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return {
        ac_job_record: (job) =>
          atWork(run).pipe(
            Effect.andThen(recordJob(workspace, id, job)),
            Effect.andThen(addRunEvent(run, { kind: "step", step: "readJob" })),
            Effect.provideService(SqlClient.SqlClient, sql),
            Effect.orDie,
            Effect.as(SAVED),
          ),
      };
    }),
  );
