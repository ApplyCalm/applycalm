// The last ready card of the live Workspace: whether the form waits on it, or its page is gone, and
// whether a press then has the agent fill it again.
import { byHand } from "@applycalm/core/page-waits";
import type { JobView } from "../../shared/job.ts";
import { closedBeforeApplying } from "../applications/closed-posting.ts";
import { atWork } from "../applications/live-record.ts";
import type { Application, FeedItem } from "../preview/model.ts";
import { fillsAgain } from "./live-fill.ts";

type ReadyItem = Extract<FeedItem, { kind: "ready" }>;

type Gone = NonNullable<ReadyItem["gone"]>;

/** Where the card has the button that has the form filled again, or what comes before it. */
const LEADS: ReadonlySet<Gone> = new Set<Gone>(["fills", "opened", "siteTaken"]);

/** What comes of a form whose page is gone, as its card says. */
function goneOf(application: Application, view: JobView, { sent }: ReadyItem): Gone {
  const waits = application.waiting === "refill" && sent === undefined;
  // In the line, opening the page would take the fill out of it.
  if (view.waitsInLine === true) return "queued";
  if (view.working || view.goingOn) return "filling";
  if (closedBeforeApplying(application)) return "stays";
  if (view.siteTaken === true) return "siteTaken";
  if (application.waiting === "site") return "stays";
  if (sent === "maybe") return "maySent";
  if (!waits && !fillsAgain(application)) return "opens";
  return view.formOpen === true ? "opened" : "fills";
}

/** What the last ready card says of its form while the application is at work. */
function standingOf(card: ReadyItem, application: Application, view: JobView): Partial<ReadyItem> {
  const waits = application.waiting === "ready" && card.sent === undefined;
  if (view.formGone === true) return { gone: goneOf(application, view, card) };
  return waits && card.gone === undefined ? { waits: true } : {};
}

/**
 * `application` with its last ready card marked as the one the form waits on, while it waits as
 * ready, so the screen holds one main action (council on #209), or as one whose page is gone. An
 * application that left work has neither, nor has one whose form the person now fills by hand.
 */
export function withReadyWaiting(view: JobView, application: Application): Application {
  if (!atWork(application.status) || byHand(view.runs)) return application;
  const last = application.feed.findLastIndex((item) => item.kind === "ready");
  const card = application.feed[last];
  if (card?.kind !== "ready") return application;
  const now = { ...card, ...standingOf(card, application, view) };
  const onCard = now.gone !== undefined && LEADS.has(now.gone);
  const feed = application.feed.map((item, index) => {
    if (index === last) return now;
    // One way to fill the form again is enough. A usage limit has its own end.
    const ends = onCard && index > last && item.kind === "ended" && item.limit === undefined;
    return ends ? { ...item, onCard } : item;
  });
  return { ...application, feed };
}
