// What the feed shows of a government job portal the person fills by hand (PRD, Journey C1): the
// last card about one offers to say that the app was wrong about the site, or right after all.
import { byHand } from "@applycalm/core/page-waits";
import type { JobView } from "../../shared/job.ts";
import type { FeedItem } from "../preview/model.ts";

/**
 * `feed` with the last site card marked when the person can still say what kind of site it is:
 * while no turn works or waits to, and no card about a site waits.
 */
export function withChange(view: JobView, feed: readonly FeedItem[]): readonly FeedItem[] {
  if (view.working || view.goingOn) return feed;
  if (feed.some((item) => item.kind === "site" && item.answer === undefined)) return feed;
  const last = feed.findLast((item) => item.kind === "site" && !item.framed);
  return feed.map((item) =>
    item === last && item.kind === "site" && item.portal ? { ...item, change: true } : item,
  );
}

/** `feed` with each unanswered question closed while the person fills the form by hand. */
export const withClosed = (view: JobView, feed: readonly FeedItem[]): readonly FeedItem[] =>
  byHand(view.runs)
    ? feed.map((item) =>
        item.kind === "question" && item.sentAt === undefined ? { ...item, closed: true } : item,
      )
    : feed;
