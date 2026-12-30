// What the agent asks before it acts, in a run with the person's own setup, as the page shows it
// while it waits, and what its feed keeps (ARCHITECTURE §3.3).
import { ApprovalAnswer, ApprovalKind, SuggestedJob } from "@applycalm/core/run-events";
import { HarnessAsk } from "@applycalm/harness-bridge/asks";
import { StepMode } from "@applycalm/core/step-mode";
import { Schema } from "effect";
import { LookedApplication } from "./looked-at.ts";

export { StepMode };

/** What names a request. */
export const ApprovalRequest = {
  /** The run that asks, and the request's number in it. */
  run: Schema.Int.check(Schema.isGreaterThan(0)),
  number: Schema.Int.check(Schema.isGreaterThan(0)),
};

/** A request that waits on the person now, with what the agent wants to do. */
export const WaitingApprovalSchema = Schema.Struct({ ...ApprovalRequest, ask: HarnessAsk });
export type WaitingApproval = typeof WaitingApprovalSchema.Type;

/** What an application's page is told of its agent's asks, and of what it stands still for. */
export const askFields = {
  /** What the agent asks the person now before it acts. */
  approvals: Schema.optionalKey(Schema.Array(WaitingApprovalSchema)),
  /**
   * What it stands still for that no card may ask, by the rule the phones are told by: its agent
   * failed, it needs a CV or a provider first, or a form waits (core's attention.ts). "again" is one
   * that waited for a CV the person added since. "refill" is a filled form whose page closed, and
   * "siteAgain" one whose site they confirm again first.
   */
  needs: Schema.optionalKey(
    Schema.Literals(["failed", "agent", "form", "again", "refill", "siteAgain"]),
  ),
  /** Whether its agent waits for a yes before each step, where the person picked that here. */
  stepMode: Schema.optionalKey(StepMode),
  /** When the person added it, where an agent suggested it. */
  suggestedAt: Schema.optionalKey(Schema.String),
  /** That agent was one outside ApplyCalm, and not the agent of another application. */
  suggestedOutside: Schema.optionalKey(Schema.Literal(true)),
};

const at = { at: Schema.String };

const ApprovalEndSchema = Schema.Struct({
  kind: Schema.Literal("approvalAnswer"),
  number: Schema.Int,
  answer: ApprovalAnswer,
  /** The application a yes added, and its names while the person still has it. */
  added: Schema.optionalKey(Schema.Int),
  named: Schema.optionalKey(LookedApplication),
  ...at,
});
export type ApprovalEnd = typeof ApprovalEndSchema.Type;

const ApprovalAskedSchema = Schema.Struct({
  kind: Schema.Literal("approval"),
  number: Schema.Int,
  asks: ApprovalKind,
  server: Schema.optionalKey(Schema.String),
  /** The job it suggested, until the person added it. */
  job: Schema.optionalKey(SuggestedJob),
  /** The application its message is for, and its names while the person still has it. */
  to: Schema.optionalKey(Schema.Int),
  named: Schema.optionalKey(LookedApplication),
  ...at,
});
export type ApprovalAsked = typeof ApprovalAskedSchema.Type;

/** The run asked the person before it acted, and how that ended (core's approvals.ts). */
export const ApprovalEventSchema = Schema.Union([ApprovalAskedSchema, ApprovalEndSchema]);
