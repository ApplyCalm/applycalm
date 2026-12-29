// The feed's lines for what the agent did beside its work on the job (ARCHITECTURE §3.6).
import type { ToolProblem } from "@applycalm/core/tool-problem";
import type { Looks } from "./live-looks.ts";

/** The agent looked at the person's other applications. */
export type LookedItem = { readonly kind: "lookedAt"; readonly at: Date } & Looks;

/** The agent met a problem with ApplyCalm's own tools, which the person can report. */
export type ToolProblemItem = { readonly kind: "toolProblem"; readonly at: Date } & ToolProblem;
