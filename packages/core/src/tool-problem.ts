// What an agent may say of a problem with ApplyCalm's own tools (ac_problem_report): two choices
// from fixed lists, so no word of the person, of a page or of the agent can reach a public report.
// A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";

/** The tools a problem can be about: those of the turns that can tell of one, or none by name. */
export const ProblemTool = Schema.Literals([
  "ac_ask_user",
  "ac_browser_act",
  "ac_browser_navigate",
  "ac_browser_snapshot",
  "ac_delegate",
  "ac_experience_search",
  "ac_handoff",
  "ac_job_record",
  "ac_playbook_get",
  "ac_profile_get",
  "ac_qa_lookup",
  "ac_resume_list",
  "ac_resume_propose",
  "ac_route_propose",
  "ac_schedule_task",
  "ac_send_to_user",
  "ac_site_confirm",
  "ac_task_status",
  "ac_thread_copy",
  "ac_thread_launch",
  "ac_thread_list",
  "ac_thread_queue",
  "ac_thread_read",
  "ac_thread_search",
  "ac_thread_wait",
  "other",
]);
export type ProblemTool = typeof ProblemTool.Type;

export const ProblemKind = Schema.Literals(["failed", "wrong_answer", "cannot", "unclear"]);
export type ProblemKind = typeof ProblemKind.Type;

export const ToolProblem = Schema.Struct({ tool: ProblemTool, problem: ProblemKind });
export type ToolProblem = typeof ToolProblem.Type;

/** The problem as a run's feed keeps it. */
export const ToolProblemEvent = Schema.Struct({
  kind: Schema.Literal("toolProblem"),
  ...ToolProblem.fields,
  at: Schema.String,
});
export type ToolProblemEvent = typeof ToolProblemEvent.Type;
