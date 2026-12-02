// The Workspace's application from the run a job link started, in the shapes the approved parts
// draw (DESIGN.md): the link the person sent, then each run's line, words, site card and notes.
import type { FeedEvent, JobRun, JobView } from "../../shared/job.ts";
import type { Application, FeedItem, StepRow } from "../preview/model.ts";

const date = (iso: string) => new Date(iso);

/** An address as the approved run shows it: its host and path. */
const hostAndPath = (address: string) => {
  const url = URL.parse(address);
  return url === null ? address : `${url.host}${url.pathname}`;
};

const stepsOf = (run: JobRun): StepRow[] =>
  run.events.flatMap((event) =>
    event.kind === "step"
      ? [
          {
            at: date(event.at),
            step: event.step,
            ...(event.detail === undefined ? {} : { detail: event.detail }),
          },
        ]
      : [],
  );

/** One run's line: how long it worked, with its steps, live while it works. */
function lineOf(run: JobRun, now: Date): FeedItem {
  const started = date(run.startedAt);
  const ended = run.endedAt === null ? now : date(run.endedAt);
  const seconds = Math.max(0, Math.round((ended.getTime() - started.getTime()) / 1000));
  const live = run.state === "working" ? { live: true } : {};
  return { kind: "run", at: started, seconds, steps: stepsOf(run), ...live };
}

/** What one event adds to the feed, besides the run's line. An answer changes its card instead. */
function noteOf(event: FeedEvent, version: string): FeedItem[] {
  const at = date(event.at);
  if (event.kind === "agent")
    return [{ kind: "agent", at, text: { en: event.text, ar: event.text } }];
  if (event.kind === "site")
    return [{ kind: "site", at, address: hostAndPath(event.address), domain: event.domain }];
  if (event.kind === "ended") return [{ kind: "ended", at, reason: event.reason, version }];
  if (event.kind === "provider") return [{ kind: "provider", at, provider: event.provider }];
  return [];
}

/** The answer folds the latest card that waits into one line. */
function answered(items: readonly FeedItem[], confirmed: boolean): FeedItem[] {
  const at = items.findLastIndex((item) => item.kind === "site" && item.answer === undefined);
  return items.map((item, index) =>
    index === at && item.kind === "site" ? { ...item, answer: confirmed ? "yes" : "no" } : item,
  );
}

function feedOf(view: JobView, now: Date): FeedItem[] {
  const first = view.runs[0]?.startedAt ?? view.application.changedAt;
  const sent: FeedItem[] =
    view.application.sourceUrl === null
      ? []
      : [{ kind: "person", at: date(first), text: view.application.sourceUrl }];
  const last = view.runs.at(-1)?.events.at(-1);
  return view.runs.reduce<FeedItem[]>((items, run) => {
    const withLine = [...items, lineOf(run, now)];
    return run.events.reduce<FeedItem[]>((kept, event) => {
      if (event.kind === "siteAnswer") return answered(kept, event.confirmed);
      // The question about a provider stays only while nothing came after it.
      if (event.kind === "provider" && event !== last) return kept;
      return [...kept, ...noteOf(event, view.codexVersion)];
    }, withLine);
  }, sent);
}

/** The site the latest card asked about, and whether the person confirmed it, if they did. */
function siteOf(view: JobView): Pick<Application, "site" | "siteConfirmed" | "waiting"> {
  const events = view.runs.flatMap((run) => run.events);
  const at = events.findLastIndex((event) => event.kind === "site");
  const ask = events[at];
  if (ask?.kind !== "site") return { siteConfirmed: false };
  const reply = events.slice(at + 1).find((event) => event.kind === "siteAnswer");
  if (reply?.kind !== "siteAnswer")
    return { site: ask.domain, siteConfirmed: false, waiting: "site" };
  return reply.confirmed ? { site: ask.domain, siteConfirmed: true } : { siteConfirmed: false };
}

/**
 * The feed of a link on a restricted site, at `now`: the link the person sent, and the card that
 * asks for the company and role. No application holds it, since no run starts.
 */
export function restrictedApplication(
  refused: { readonly link: string; readonly site: string },
  newApplication: string,
  now: Date,
): Application {
  return {
    id: "",
    role: newApplication,
    company: "",
    siteConfirmed: false,
    status: "inProgress",
    changed: now,
    agentDriving: false,
    tabs: [],
    feed: [
      { kind: "person", at: now, text: refused.link },
      { kind: "restricted", at: now, site: refused.site, live: true },
    ],
  };
}

/**
 * The application `view` holds, as the Workspace draws it at `now`. A job the agent has not read
 * goes by `newApplication`, with no company.
 */
export function applicationOf(view: JobView, newApplication: string, now: Date): Application {
  const { application, working } = view;
  return {
    id: application.id,
    role: application.role ?? newApplication,
    company: application.company ?? "",
    ...siteOf(view),
    ...(application.route === null ? {} : { route: application.route }),
    ...(application.location === null ? {} : { location: application.location }),
    status: application.status,
    changed: date(application.changedAt),
    // Until the site is confirmed, the agent drives the tab only to read.
    agentDriving: working,
    ...(working ? { agentReads: true } : {}),
    tabs: [],
    feed: feedOf(view, now),
  };
}
