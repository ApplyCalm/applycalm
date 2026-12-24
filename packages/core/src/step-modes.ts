// The mode the person picked for an application (step-mode.ts), which holds for every turn of it.
import { Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { statusOf } from "./applications.ts";
import { StepMode } from "./step-mode.ts";

/** The mode the person picked for application `application`, or undefined while it follows Settings. */
export const stepModeOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ mode: Schema.NullOr(StepMode) }),
      execute: (key) => sql`SELECT step_mode AS mode FROM applications WHERE id = ${key}`,
    });
    return Option.getOrUndefined(yield* find(application))?.mode ?? undefined;
  });

/** Keeps `mode` for application `application`, in place of any pick before it. */
export const chooseStepMode = (application: number, mode: StepMode) =>
  Effect.gen(function* () {
    yield* statusOf(application);
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE applications SET step_mode = ${mode} WHERE id = ${application}`;
  });
