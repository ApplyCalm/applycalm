// The two lines the feed keeps of what an agent schedules for later (agent-plans.ts), and all it
// keeps of what an agent did beside its work.
import { Schema } from "effect";
import { ToolProblemEvent } from "./tool-problem.ts";

/** The most days after a form was sent that an agent may plan its follow-up for. */
export const MOST_PLAN_DAYS = 90;

export const PlanDays = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MOST_PLAN_DAYS }));

/** The follow-up comes `days` days after the form was sent. `usual`: the person took their usual day back. */
const FollowUpPlanEvent = Schema.Struct({
  kind: Schema.Literal("followUpPlan"),
  days: PlanDays,
  usual: Schema.optionalKey(Schema.Literal(true)),
  at: Schema.String,
});

/** The employer's job list can be followed, which only the person's press does. */
const FollowTipEvent = Schema.Struct({
  kind: Schema.Literal("followTip"),
  at: Schema.String,
});

export const AgentLineEvent = Schema.Union([ToolProblemEvent, FollowUpPlanEvent, FollowTipEvent]);
