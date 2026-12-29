// What the page shows of the form's site, and of a government job portal the person fills by hand
// (PRD, Journey C1): the last card about one offers to say that the app was wrong about the site,
// or right after all.
import { byHand } from "@applycalm/core/page-waits";
import type { JobView } from "../../shared/job.ts";
import { closedBeforeApplying } from "../applications/closed-posting.ts";
import { atWork } from "../applications/live-record.ts";
import type { Application, FeedItem } from "../preview/model.ts";

/** When the posting closed, if it closed before the person applied (ARCHITECTURE §6.3). */
export function closingOf({ application }: JobView): string | undefined {
  const { status, postingClosedAt } = application;
  if (postingClosedAt === null) return undefined;
  return closedBeforeApplying({ status, postingClosed: new Date(postingClosedAt) })
    ? postingClosedAt
    : undefined;
}

/** Whether a turn can still work on the application: it is at work, and its posting open. */
export const workOnIn = (view: JobView): boolean =>
  closingOf(view) === undefined && atWork(view.application.status);

/**
 * The site of the form, which the latest card but a frame's asked about, and whether the person
 * confirmed it, if they did. A portal is no site to confirm, and is the route until they say that
 * it is none. A frame's card waits on them too. Out of work, or once the posting closed, nothing
 * waits, and a site that nobody confirmed is no fact of the application.
 */
export function siteOf(
  view: JobView,
): Pick<Application, "site" | "siteConfirmed" | "waiting" | "route"> {
  const events = view.runs.flatMap((run) => run.events);
  const last = events.findLast((event) => event.kind === "site" || event.kind === "siteAnswer");
  const working = workOnIn(view);
  const framed = working && last?.kind === "site" && last.framed;
  const waits = framed ? { waiting: "frameSite" as const } : {};
  const at = events.findLastIndex((event) => event.kind === "site" && !event.framed);
  const ask = events[at];
  if (ask?.kind !== "site") return { siteConfirmed: false };
  const reply = events.slice(at + 1).find((event) => event.kind === "siteAnswer");
  const confirmed = reply?.kind === "siteAnswer" ? reply.confirmed : undefined;
  if (confirmed === true)
    return { site: ask.domain, siteConfirmed: view.siteTaken !== true, ...waits };
  const route = ask.portal ? { route: "portal" as const } : {};
  if (confirmed === undefined && !working) return { siteConfirmed: false, ...route };
  if (confirmed === false) return { siteConfirmed: false, ...route, ...waits };
  if (ask.portal) return { siteConfirmed: false, ...route, waiting: "portal" };
  return { site: ask.domain, siteConfirmed: false, waiting: "site" };
}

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

/** The feed of a closed posting, whose cards about a site ask nothing any more. */
export const closedSites = (items: readonly FeedItem[]): FeedItem[] =>
  items.map((item) =>
    item.kind === "site" && item.answer === undefined ? { ...item, closed: true } : item,
  );

/** Out of work nobody is asked about a site any more, and back at work its card is there again. */
export const settledSite = (items: readonly FeedItem[]): FeedItem[] =>
  items.filter((item) => item.kind !== "site" || item.answer !== undefined);
