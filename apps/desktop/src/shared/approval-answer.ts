// What the page sends back when the agent asks the person before it acts (ARCHITECTURE §3.3). The
// main process checks it with this schema (rule 26).
import { ASK_ANSWER_MAX } from "@applycalm/harness-bridge/asks";
import { Schema } from "effect";
import { ApprovalRequest, StepMode } from "./approvals.ts";
import type { AskedQuestion } from "./asked-questions.ts";
import { ApplicationIdSchema } from "./job.ts";

// In the questions' own order. An id is the agent's, and one such as `__proto__` names no safe key.
const Answers = Schema.Array(Schema.String.check(Schema.isMaxLength(ASK_ANSWER_MAX)));

/** The person's answer to one request of one run. A yes to questions holds the answer to each. */
export const ApprovalAnswerSchema = Schema.Struct({
  application: ApplicationIdSchema,
  ...ApprovalRequest,
  allowed: Schema.Boolean,
  answers: Schema.optionalKey(Answers),
});
export type ApprovalGiven = Omit<typeof ApprovalAnswerSchema.Type, "application">;

/** The mode the person picked for one application, whose agent goes by it from its next step. */
export const StepModePickSchema = Schema.Struct({
  application: ApplicationIdSchema,
  mode: StepMode,
});
export type StepModePick = typeof StepModePickSchema.Type;

export interface ApprovalCalls {
  /** The person's yes or no to one request of the run at work. A late one does nothing. */
  readonly answerApproval: (application: string, given: ApprovalGiven) => Promise<boolean>;
  /** Keeps the mode the person picked for an application, from its agent's next step on. */
  readonly pickStepMode: (pick: StepModePick) => Promise<void>;
  /** The questions `applications` wait with, each with what the same one of another form has. */
  readonly getAskedQuestions: (
    applications: readonly string[],
  ) => Promise<readonly AskedQuestion[]>;
}
