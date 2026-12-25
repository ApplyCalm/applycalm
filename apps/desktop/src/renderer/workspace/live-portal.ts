// The person's change of mind about a government job portal, by hand or filled by the agent, which
// the last answered card about one offers (PRD, Journey C1).
import type { JobView } from "../../shared/job.ts";
import type { FeedItem } from "../preview/model.ts";

/**
 * `feed` with the last site card marked when the person can change what they said about a portal:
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
