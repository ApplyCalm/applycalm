// What an application that stands still needs of the person: an answer to its agent's request, or
// what no card asks, by core's rule, which the phones are told by too (attention.ts): its agent
// stopped, it waits for a CV or a provider, or the page of its filled form closed.
import { lastWord } from "@applycalm/core/page-waits";
import type { JobView } from "../../shared/job.ts";
import type { Application, Waiting } from "../preview/model.ts";

/** What the agent's first request waits for: an answer, a look at what it suggests, or a yes or a no. */
export function approvalWaits({
  approvals = [],
}: JobView): Pick<Application, "waiting" | "agentAsks"> {
  const kind = approvals[0]?.ask.kind;
  if (kind === undefined) return {};
  if (kind === "questions") return { waiting: "question", agentAsks: true };
  if (kind === "message") return { waiting: "message", agentAsks: true };
  const suggests = kind === "application" || kind === "copy" || kind === "cvBack";
  return { waiting: suggests ? "suggestion" : "approval", agentAsks: true };
}

/** Whether a turn is due that only Continue starts, as the last one ended with words alone. */
export const stoppedShort = (view: JobView): boolean =>
  view.askedNothing === true && view.turnDue && !view.goingOn && view.waitsInLine !== true;

function standsFor(view: JobView): Waiting | undefined {
  if (view.working || view.goingOn || view.waitsInLine === true) return undefined;
  if (view.needs === "form" || view.needs === "refill") return view.needs;
  if (view.needs === "siteAgain") return "site";
  if (view.needs === "failed") return "stopped";
  if (view.needs === "again") return "tryAgain";
  if (view.needs === "agent")
    return lastWord(view.runs.at(-1)?.events ?? [])?.kind === "noCv" ? "noCv" : "provider";
  const { status, postingClosedAt } = view.application;
  if (status === "inProgress" && postingClosedAt === null && stoppedShort(view)) return "stopped";
  // Its header says the saved status, as after the person took it out of the waiting line.
  const saved = postingClosedAt === null && (status === "needsYou" || status === "ready");
  return saved ? "savedStatus" : undefined;
}

type Shown = Pick<Application, "waiting" | "status" | "askedAt">;

/** `shown` with what it stands still for, where nothing else on it asks the person. */
export function withStanding<Row extends Shown>(view: JobView, shown: Row): Row {
  // The agent can work on while its helper waits for a yes.
  if (shown.waiting === "helper") return { ...shown, status: "needsYou" };
  const waiting = shown.waiting === undefined ? standsFor(view) : undefined;
  if (waiting === undefined) return shown;
  if (waiting === "savedStatus") return { ...shown, waiting };
  // The end of a run changes nothing else of the application, so its row could not be unread.
  const ended = view.runs.at(-1)?.endedAt;
  const askedAt = ended == null ? {} : { askedAt: new Date(ended) };
  return { ...shown, waiting, status: "needsYou", ...askedAt };
}
