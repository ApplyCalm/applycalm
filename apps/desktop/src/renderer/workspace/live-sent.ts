// The line of a form the person sent themselves: the application moved to Applied by itself, or the
// line asks, as the page did not say it arrived (PRD, Journey B step 9).
import type { FeedEvent, JobView } from "../../shared/job.ts";
import { atWork } from "../applications/live-record.ts";
import type { FeedItem, Status } from "../preview/model.ts";

type Sent = Extract<FeedEvent, { kind: "applied" | "maybeSent" }>;

/** Whether `event` tells what became of a form the person sent. */
export const isSent = (event: FeedEvent): event is Sent =>
  event.kind === "applied" || event.kind === "maybeSent";

const WORK: Readonly<Record<Extract<Sent, { kind: "applied" }>["from"], Status>> = {
  in_progress: "inProgress",
  needs_you: "needsYou",
  ready: "ready",
};

/** The line `sent` shows in the feed of `view`, with its button only while it still helps. */
export function sentLine(sent: Sent, view: JobView): FeedItem {
  const { status } = view.application;
  const line = { at: new Date(sent.at), site: sent.site };
  if (sent.kind === "maybeSent")
    return { kind: "maybeSent", ...line, ...(atWork(status) ? { asks: true } : {}) };
  // A later move to Applied is the person's own, and takes the way back with it.
  const stands = status === "applied" && view.appliedAt === sent.at;
  const back = stands ? { back: WORK[sent.from] } : {};
  return { kind: "applied", ...line, ...back };
}
