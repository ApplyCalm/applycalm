// The last ready card of the live Workspace: whether the form waits on it, or its page is gone, and
// whether a press then has the agent fill it again.
import { byHand } from "@applycalm/core/page-waits";
import type { JobView } from "../../shared/job.ts";
import { closedBeforeApplying } from "../applications/closed-posting.ts";
import { atWork } from "../applications/live-record.ts";
import type { Application, FeedItem } from "../preview/model.ts";
import { fillsAgain } from "./live-fill.ts";

type ReadyItem = Extract<FeedItem, { kind: "ready" }>;

/** What the last ready card says of its form while the application is at work. */
function standingOf(card: ReadyItem, application: Application, view: JobView): Partial<ReadyItem> {
  const waits = application.waiting === "ready" && card.sent === undefined;
  if (view.formGone !== true) return waits ? { waits: true } : {};
  // Its turn has the page, or gets it once its place in the line comes.
  const busy = view.working || view.goingOn || view.waitsInLine === true;
  const fills = !busy && !closedBeforeApplying(application) && (waits || fillsAgain(application));
  return { gone: fills ? "fills" : "stays" };
}

/**
 * `application` with its last ready card marked as the one the form waits on, while it waits as
 * ready, so the screen holds one main action (council on #209), or as one whose page is gone. An
 * application that left work has neither, nor has one whose form the person now fills by hand.
 */
export function withReadyWaiting(view: JobView, application: Application): Application {
  if (!atWork(application.status) || byHand(view.runs)) return application;
  const last = application.feed.findLastIndex((item) => item.kind === "ready");
  const feed = application.feed.map((item, index) =>
    index === last && item.kind === "ready"
      ? { ...item, ...standingOf(item, application, view) }
      : item,
  );
  return { ...application, feed };
}
