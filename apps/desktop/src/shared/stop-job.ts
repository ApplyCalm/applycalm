// What a press on Stop or Force stop sends, from the page or a phone.
import { Schema } from "effect";
import { ApplicationIdSchema } from "./job.ts";

export const StopJobSchema = Schema.Union([
  Schema.Struct({
    application: ApplicationIdSchema,
    turnId: Schema.UndefinedOr(Schema.Int),
    /** Force stop, which ends the agent's programs when it has not answered Stop. */
    force: Schema.optionalKey(Schema.Literal(true)),
  }),
  /** A phone's, for an application that waits in the line, whose turn has not begun. */
  Schema.Struct({ application: ApplicationIdSchema, inLine: Schema.Literal(true) }),
]);
