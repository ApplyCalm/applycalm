// The feed's lines for what the agent did beside its work on the job (ARCHITECTURE §3.6).
import type { ToolProblem } from "@applycalm/core/tool-problem";
import type { Looks } from "./live-looks.ts";

/** The agent looked at the person's other applications. */
export type LookedItem = { readonly kind: "lookedAt"; readonly at: Date } & Looks;

/** The agent met a problem with ApplyCalm's own tools, which the person can report. */
export type ToolProblemItem = { readonly kind: "toolProblem"; readonly at: Date } & ToolProblem;

/** The agent planned the day the person hears to follow up. */
export interface FollowUpPlanItem {
  readonly kind: "followUpPlan";
  readonly at: Date;
  /** How many days after the person sent the application. */
  readonly days: number;
  /** The person went back to their usual day. */
  readonly usual?: true;
  /** The application whose usual day a press can still bring back, while it is not sent. */
  readonly undo?: string;
}

/** The agent says that the employer of `application` can be followed. */
export interface FollowTipItem {
  readonly kind: "followTip";
  readonly at: Date;
  readonly application: string;
}

/** A line of what the agent did beside its work. */
export type AgentLineItem = LookedItem | ToolProblemItem | FollowUpPlanItem | FollowTipItem;
