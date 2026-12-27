// What an application that stands still needs of the person: an answer to its agent's request, or
// what no card asks, by core's rule, which the phones are told by too (attention.ts): its agent
// stopped, or it waits for a CV or a provider.
import type { JobView } from "../../shared/job.ts";
import type { Application, Waiting } from "../preview/model.ts";

/** What the agent's first request waits for: an answer, a look at its suggestion, or a yes or a no. */
export function approvalWaits({
  approvals = [],
}: JobView): Pick<Application, "waiting" | "agentAsks"> {
  const kind = approvals[0]?.ask.kind;
  if (kind === undefined) return {};
  if (kind === "questions") return { waiting: "question", agentAsks: true };
  return { waiting: kind === "application" ? "suggestion" : "approval", agentAsks: true };
}

function standsFor(view: JobView): Waiting | undefined {
  if (view.working || view.goingOn || view.waitsInLine === true) return undefined;
  if (view.needs === undefined || view.needs === "form") return view.needs;
  if (view.needs === "failed") return "stopped";
  return view.runs.at(-1)?.events.at(-1)?.kind === "noCv" ? "noCv" : "provider";
}

/** `shown` with what it stands still for, where nothing else on it asks the person. */
export function withStanding<Shown extends Pick<Application, "waiting" | "status">>(
  view: JobView,
  shown: Shown,
): Shown {
  const waiting = shown.waiting === undefined ? standsFor(view) : undefined;
  if (waiting === undefined) return shown;
  return { ...shown, waiting, status: shown.status === "inProgress" ? "needsYou" : shown.status };
}
