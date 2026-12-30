// The line of a form the person sent themselves: the application moved to Applied by itself, or the
// line asks, as the page did not say it arrived (PRD, Journey B step 9).
import { maybeSentIn } from "@applycalm/core/page-waits";
import type { FeedEvent, JobView } from "../../shared/job.ts";
import { atWork } from "../applications/live-record.ts";
import type { FeedItem, Status } from "../preview/model.ts";

type Sent = Extract<FeedEvent, { kind: "applied" | "maybeSent" }>;

/** Whether `event` tells what became of a form the person sent. */
export const isSent = (event: FeedEvent): event is Sent =>
  event.kind === "applied" || event.kind === "maybeSent";

// A download or a form a page sent is the tab's, not the agent's, so it is no word after the
// provider question. Nor is a call, which only the detailed view shows.
const NO_WORD = new Set<FeedEvent["kind"]>(["download", "held", "heldLetGo", "heldEnded", "call"]);
/** Whether `event` is a word of the agent's or the person's in the feed. */
export const isWord = (event: FeedEvent) => !NO_WORD.has(event.kind) && !isSent(event);

const WORK: Readonly<Record<Extract<Sent, { kind: "applied" }>["from"], Status>> = {
  in_progress: "inProgress",
  needs_you: "needsYou",
  ready: "ready",
};

/** The line `sent` shows in the feed of `view`, with its button only while it still helps. */
export function sentLine(sent: Sent, view: JobView): FeedItem {
  const { status } = view.application;
  const line = { at: new Date(sent.at), site: sent.site };
  if (sent.kind === "maybeSent") {
    const events = view.runs.flatMap((run) => run.events);
    // A form handed over since is the step the person is at, so this line leads no more.
    const older = events
      .slice(events.indexOf(sent))
      .some((event) => event.kind === "handoff" && event.reason === "ready_to_submit");
    if (sent.notArrived === true) return { kind: "maybeSent", ...line, notArrived: true };
    const asks = atWork(status) ? { asks: true as const } : {};
    return { kind: "maybeSent", ...line, ...asks, ...(older ? { older } : {}) };
  }
  // A later move to Applied is the person's own, and takes the way back with it.
  const stands = status === "applied" && view.appliedAt === sent.at;
  const back = stands ? { back: WORK[sent.from] } : {};
  return { kind: "applied", ...line, ...back };
}

/** The line of a follow-up an agent planned, with its way back while the person can still take it. */
export function planLine(
  plan: Extract<FeedEvent, { kind: "followUpPlan" }>,
  view: JobView,
): FeedItem {
  const line = { kind: "followUpPlan" as const, at: new Date(plan.at), days: plan.days };
  if (plan.usual === true) return { ...line, usual: true };
  const { id, status } = view.application;
  return atWork(status) ? { ...line, undo: id } : line;
}

// The statuses of an application that went out. An archived one may never have.
const WENT_OUT: readonly Status[] = ["applied", "interview", "offer"];

/** Whether the form of a ready card was sent, as far as `later`, the events after it, tell. */
export function sentSince(later: readonly FeedEvent[], status: Status): { sent?: "yes" | "maybe" } {
  if (WENT_OUT.includes(status)) return { sent: "yes" };
  return maybeSentIn(later) ? { sent: "maybe" } : {};
}
