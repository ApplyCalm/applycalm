// What is new in an application's feed since a screen reader last heard of it, as T3 Code derives
// what it announces of an open thread (threadActivityAnnouncement.ts, turnDetailAnnouncement.ts).
import type { FeedItem, RunRow } from "../preview/model.ts";
import { keysOf } from "./feed-parts.ts";

/** What the last reading of the feed held. */
export interface Heard {
  readonly keys: ReadonlySet<string>;
  /** The run at work, by its key. */
  readonly run: string | undefined;
  /** That run was stopped and still ends. */
  readonly stopping: boolean;
  readonly steps: number;
  /** The helpers at work or waiting for a yes, by their keys. */
  readonly helping: ReadonlySet<string>;
}

export interface News {
  /** A run began. */
  readonly started: boolean;
  /** The run at work was stopped, and still ends. */
  readonly stops: boolean;
  /** The run at work ended, and nothing after it waits on the person or says why. */
  readonly done: boolean;
  /** The entries that are new, and each helper that ended since. */
  readonly entries: readonly FeedItem[];
  /** The step the run is at now, when it is a new one. */
  readonly step: RunRow | undefined;
  /** The last step of the run that ended, when it came with the end. */
  readonly lastStep: RunRow | undefined;
}

// These say nothing of how the run ended. A form the person sent is their own doing.
const BESIDE: readonly FeedItem["kind"][] = [
  "run",
  "agent",
  "person",
  "download",
  "missingFile",
  "applied",
  "maybeSent",
  "hidden",
  "lookedAt",
  "toolProblem",
  "followUpPlan",
  "followTip",
  "suggested",
  "tookOver",
  "helper",
  "cleared",
  "forked",
  "copyMade",
];

/** An entry that says on its own how the run ended, or what the person does next. */
function speaks(item: FeedItem): boolean {
  if (item.kind === "site") return item.answer === undefined && !item.closed;
  if (item.kind === "fit") return !item.chosen && item.skipped === undefined;
  if (item.kind === "cv") return item.approvedAt === undefined;
  if (item.kind === "question") return item.sentAt === undefined && !item.closed;
  if (item.kind === "approval") return item.waiting !== undefined;
  return !BESIDE.includes(item.kind);
}

// After a failed refresh a run has no end and no length, so it is not known to have ended.
const works = (item: FeedItem): boolean =>
  item.kind === "run" && (item.live === true || item.seconds === null);

const stopsIn = (item: FeedItem | undefined): boolean =>
  item?.kind === "run" && item.stopping === true;

const stepsOf = (item: FeedItem | undefined): readonly RunRow[] =>
  item?.kind === "run" ? item.steps : [];

const helps = (item: FeedItem): boolean =>
  item.kind === "helper" && (item.state === "working" || item.state === "asking");

/** The newest of `steps` when there are more than were `heard`. */
const newest = (steps: readonly RunRow[], heard: number): RunRow | undefined =>
  steps.length > heard ? steps.at(-1) : undefined;

/**
 * The news of `feed` since `heard`, and what to remember of it. The first reading is a silent
 * start, so opening an application never replays what already happened in it.
 */
export function newsOf(
  heard: Heard | undefined,
  feed: readonly FeedItem[],
): { readonly heard: Heard; readonly news: News | undefined } {
  const named = keysOf(feed);
  const keys = named.map((key, index) => {
    const item = feed[index];
    // Each look says its line again, as the line of the look before it takes it in.
    if (item?.kind === "lookedAt") return `${key}-${item.looks}`;
    // So does a planned follow-up as the person changes its days.
    return item?.kind === "followUpPlan" && item.usual ? `${key}-usual` : key;
  });
  // Under its other days a plan was not heard, so a change back is said as well.
  const unheard = new Set(
    feed.flatMap((item, index) =>
      item.kind === "followUpPlan"
        ? [item.usual ? (named[index] ?? "") : `${named[index]}-usual`]
        : [],
    ),
  );
  const at = feed.findLastIndex(works);
  const run = at < 0 ? undefined : keys[at];
  const steps = stepsOf(feed[at]);
  const helping = new Set(feed.flatMap((item, index) => (helps(item) ? (keys[index] ?? []) : [])));
  const same = run === heard?.run;
  const now = {
    keys: new Set([...[...(heard?.keys ?? [])].filter((key) => !unheard.has(key)), ...keys]),
    run,
    // A failed refresh says nothing of a stop, and the run it hides still stops.
    stopping: stopsIn(feed[at]) || (same && heard?.stopping === true),
    steps: steps.length,
    helping,
  };
  if (heard === undefined) return { heard: now, news: undefined };
  const ended = same || heard.run === undefined ? undefined : feed[keys.indexOf(heard.run)];
  const lastRun = feed.findLastIndex((entry) => entry.kind === "run");
  const fresh = (key = "") => !heard.keys.has(key) || (heard.helping.has(key) && !helping.has(key));
  return {
    heard: now,
    news: {
      started: run !== undefined && run !== heard.run,
      stops: now.stopping && !(same && heard.stopping),
      done: run === undefined && heard.run !== undefined && !feed.slice(lastRun).some(speaks),
      entries: feed.filter((_, index) => fresh(keys[index])),
      step: newest(steps, same ? heard.steps : 0),
      lastStep: newest(stepsOf(ended), heard.steps),
    },
  };
}
