// The questions several applications wait with, as Your turn reads them to ask each only once.
import { Schema } from "effect";
import { ApplicationIdSchema } from "./job.ts";

/** More applications than wait for a person at once. All are read together, as any can name a job. */
const APPLICATIONS_MAX = 10_000;

export const AskedApplicationsSchema = Schema.Array(ApplicationIdSchema).check(
  Schema.isMaxLength(APPLICATIONS_MAX),
);

const AskedQuestionSchema = Schema.Struct({
  application: ApplicationIdSchema,
  number: Schema.Int,
  at: Schema.String,
  question: Schema.String,
  /** What the agent drafted, or nothing. */
  draft: Schema.String,
  /** The saved answer the draft translates. */
  original: Schema.optionalKey(Schema.Struct({ text: Schema.String, language: Schema.String })),
  options: Schema.optionalKey(Schema.Array(Schema.String)),
  /** What the same question of other forms has too. One that stands alone has none. */
  same: Schema.optionalKey(Schema.String),
});
export type AskedQuestion = typeof AskedQuestionSchema.Type;

export const parseAskedQuestions = Schema.decodeUnknownSync(Schema.Array(AskedQuestionSchema));
