// What the page sends back when the agent asks the person before it acts (ARCHITECTURE §3.3). The
// main process checks it with this schema (rule 26).
import { Schema } from "effect";
import { ApprovalRequest } from "./approvals.ts";
import { ApplicationIdSchema } from "./job.ts";

/** The longest answer the person may write to a question the agent's own setup asks. */
export const ASK_ANSWER_MAX = 4000;

const Answers = Schema.Record(
  Schema.String.check(Schema.isMaxLength(200)),
  Schema.String.check(Schema.isMaxLength(ASK_ANSWER_MAX)),
);

/** The person's answer to one request of one run. A yes to questions holds the answer to each. */
export const ApprovalAnswerSchema = Schema.Struct({
  application: ApplicationIdSchema,
  ...ApprovalRequest,
  allowed: Schema.Boolean,
  answers: Schema.optionalKey(Answers),
});
export type ApprovalGiven = Omit<typeof ApprovalAnswerSchema.Type, "application">;

export interface ApprovalCalls {
  /** The person's yes or no to one request of the run at work. A late one does nothing. */
  readonly answerApproval: (application: string, given: ApprovalGiven) => Promise<void>;
}
