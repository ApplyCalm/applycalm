// What the page calls about an application's helpers (ARCHITECTURE §3.7). The main process checks
// each input with these schemas (rule 26), and the preload each answer.
import { Schema } from "effect";
import { agentParts, ApplicationIdSchema, MESSAGE_MAX } from "./job.ts";
import { SafeSingleLine } from "./settings.ts";

const HelperIdSchema = Schema.Int.check(Schema.isGreaterThan(0));

/** The person's Stop on one helper, which leaves its turn and the other helpers at work. */
export const StopHelperSchema = Schema.Struct({
  application: ApplicationIdSchema,
  helper: HelperIdSchema,
});

/** The person's yes or no to who gets the application's details through a helper. */
export const HelperAnswerSchema = Schema.Struct({
  application: ApplicationIdSchema,
  helper: HelperIdSchema,
  allow: Schema.Boolean,
});
export type HelperAnswer = typeof HelperAnswerSchema.Type;

/** What the person asks a helper on a model they named with `@` in the message box. */
export const HelperAskSchema = Schema.Struct({
  application: ApplicationIdSchema,
  text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(MESSAGE_MAX)),
  agent: Schema.Struct(agentParts),
  /** Whom the notice beside the message named. A helper that would tell anyone else starts nothing. */
  to: SafeSingleLine(200),
});
export type HelperAsk = typeof HelperAskSchema.Type;

/**
 * What came of it: the helper started, too many of the person's work already, no agent has worked
 * on the application yet, or the model or who gets the details is another one by now.
 */
export const HelperAskedSchema = Schema.Literals(["asked", "limit", "noRun", "changed"]);
export type HelperAsked = typeof HelperAskedSchema.Type;
export const parseHelperAsked = Schema.decodeUnknownSync(HelperAskedSchema);

export interface HelperCalls {
  /** The person's Stop on one helper, by its id. It fails when the helper could not be stopped. */
  readonly stopHelper: (application: string, helper: number) => Promise<void>;
  /** Asks a helper on the model the person named. It fails when the app could not keep the ask. */
  readonly askHelper: (ask: HelperAsk) => Promise<HelperAsked>;
  /** Answers a helper that waits for the person's yes. It fails when the app could not keep it. */
  readonly answerHelper: (answer: HelperAnswer) => Promise<void>;
}
