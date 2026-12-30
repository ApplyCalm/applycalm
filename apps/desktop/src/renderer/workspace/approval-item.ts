import type { ApprovalAnswer, ApprovalKind, SuggestedJob } from "@applycalm/core/run-events";
import type { WaitingApproval } from "../../shared/approvals.ts";
import type { LookedApplication } from "../../shared/looked-at.ts";

/** What the agent asked before it acted, in a run with the person's own setup (ARCHITECTURE §3.3). */
export interface ApprovalItem {
  readonly kind: "approval";
  readonly at: Date;
  /** The request's number in its run. */
  readonly number: number;
  readonly asks: ApprovalKind;
  /** The person's own MCP server that asked, if one did. */
  readonly server?: string;
  /** What it asks for, while it waits on the person. */
  readonly waiting?: WaitingApproval;
  /** How it ended, where the run kept that. */
  readonly answer?: ApprovalAnswer;
  /** The job of a new application it suggested, unless the person added it. */
  readonly job?: SuggestedJob;
  /** The application its message or its CV is for, while the person still has it. */
  readonly to?: LookedApplication;
  /** The application or the copy the person's yes made, while they still have it. */
  readonly added?: LookedApplication;
}
