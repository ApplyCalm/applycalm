// Where the feed shows each of the person's messages, as T3 Code's timeline does: a message stands
// before the run that read it, one sent into a run at work stands where that run read it, and a
// queued one stands at the end until a run takes it. The person's clears split the feed into parts.
// A time places nothing across a clear's line, as the clock can be set back.
import type { JobView } from "../../shared/job.ts";
import { linkOnly } from "../../shared/shown-agent.ts";
import type { FeedItem } from "../preview/model.ts";

type Sent = JobView["messages"][number];
type Clear = NonNullable<JobView["clears"]>[number];
type Run = Pick<JobView["runs"][number], "id" | "events">;

/** The feed so far, and how many of the person's messages it shows. */
export interface Placed {
  readonly items: FeedItem[];
  readonly shown: number;
}

/** A place in the feed: how many clears stand before it, and its time. */
export interface FeedPlace {
  readonly part: number;
  readonly at: string;
}

/**
 * A message, or the line of a clear, and where it stands. A message that `opens` a run stands
 * before that run's line, and the line of a clear `closes` its part.
 */
export interface MessageAt extends FeedPlace {
  readonly item: FeedItem;
  readonly opens: boolean;
  readonly closes: boolean;
}

/** The part of the feed the line of `run` stands in. */
export const partOf = (clears: readonly Clear[], run: Pick<Run, "id">): number =>
  clears.filter((clear) => clear.run < run.id).length;

/**
 * The part each event of `run` stands in. A clear stands after the words the agent had said by
 * then and before its next ones, and between those by its time.
 */
export function partsOf(clears: readonly Clear[], run: Run): number[] {
  const { events } = run;
  const spoken = events.flatMap(({ kind }, index) => (kind === "agent" ? [index] : []));
  const lines = clears
    .filter((clear) => clear.run === run.id)
    .map(({ at, words }) => {
      const next = spoken[words] ?? events.length;
      const from = (spoken[words - 1] ?? -1) + 1;
      const later = events.findIndex((event, index) => index >= from && event.at > at);
      return later === -1 ? next : Math.min(later, next);
    });
  const before = partOf(clears, run);
  return events.map((_, index) => before + lines.filter((line) => line <= index).length);
}

/** The part an entry of `run` stands in. A helper has none and stands by its time alone. */
export function partIn(clears: readonly Clear[], run: Run): (entry: object) => number | undefined {
  const parts = partsOf(clears, run);
  const places = new Map<object, number | undefined>(
    run.events.map((event, index) => [event, parts[index]]),
  );
  return (entry) => places.get(entry);
}

/**
 * The messages but the first `words`, each at its place in the feed with the clears among them, and
 * none that is queued.
 */
export function placesOf(
  { messages, runs, clears = [] }: Pick<JobView, "messages" | "runs" | "clears">,
  words: number,
): MessageAt[] {
  const placed = messages.slice(words).flatMap((message): MessageAt[] => {
    if (message.queued !== undefined) return [];
    const taken = clears.findIndex(({ id }) => id === message.clear);
    const part = taken === -1 ? clears.length : taken;
    const of = { item: personItem(message), part, closes: false };
    if (message.steeredAt !== undefined) return [{ ...of, at: message.steeredAt, opens: false }];
    const reader = runs.find((run) => run.id === message.run);
    return [{ ...of, at: reader?.startedAt ?? message.sentAt, opens: reader !== undefined }];
  });
  const lines = clears.map(({ at }, part): MessageAt => {
    return { item: { kind: "cleared", at: new Date(at) }, part, at, opens: false, closes: true };
  });
  return [...placed, ...lines].toSorted(
    (one, other) =>
      one.part - other.part ||
      Number(one.closes) - Number(other.closes) ||
      (one.at < other.at ? -1 : one.at > other.at ? 1 : 0),
  );
}

/** A message as the feed draws it. */
export function personItem(
  message: Sent,
  steering: readonly number[] = [],
): Extract<FeedItem, { kind: "person" }> {
  const { text, sentAt, pictures, documents, otherFiles, fields, mentions } = message;
  const { queued, steeredAt } = message;
  const onItsWay = queued !== undefined && steering.includes(queued);
  return {
    kind: "person",
    at: new Date(sentAt),
    text,
    ...(pictures.length === 0 ? {} : { pictures }),
    ...(documents === undefined ? {} : { documents }),
    ...(otherFiles === undefined ? {} : { otherFiles }),
    ...(fields === undefined ? {} : { fields }),
    ...(mentions === undefined ? {} : { mentions }),
    ...(queued === undefined
      ? {}
      : { queued: { message: queued, sentAt, ...(onItsWay ? { steering: true } : {}) } }),
    ...(steeredAt === undefined ? {} : { steered: true }),
  };
}

/** The messages no run has taken yet, which the feed ends with. */
export const queuedItems = ({
  messages,
  steering,
}: Pick<JobView, "messages" | "steering">): FeedItem[] =>
  messages
    .filter(({ queued }) => queued !== undefined)
    .map((message) => personItem(message, steering));

/**
 * `placed` with the messages of `places` it does not show yet that stand before `before`, or, as a
 * run's line comes, that stand right before it. A place with no part stands by its time alone.
 */
export function withMessages(
  places: readonly MessageAt[],
  placed: Placed,
  before?: { readonly part?: number | undefined; readonly at: string },
  line = false,
): Placed {
  const stands = ({ part, at, opens, closes }: MessageAt) => {
    if (before === undefined) return true;
    if (before.part !== undefined && (closes || part !== before.part)) return part < before.part;
    return at < before.at || (line && opens && at === before.at);
  };
  const later = places.findIndex((place, index) => index >= placed.shown && !stands(place));
  const shown = later === -1 ? places.length : later;
  const sent = places.slice(placed.shown, shown).map(({ item }) => item);
  return { items: [...placed.items, ...sent], shown };
}

/**
 * `feed` with its last clear saying that the search has no words left, when the person sent nothing
 * since and no turn works. Their next message gives it words again (core message-reads.ts).
 */
export function withWordsWanted(view: JobView, feed: FeedItem[]): FeedItem[] {
  const { messages, runs, application, agent, clears = [] } = view;
  const waits = !view.working && !view.goingOn && runs.length > 0 && !linkOnly(agent);
  const cleared = clears.at(-1)?.at;
  const gone = cleared !== undefined && messages.every(({ sentAt }) => sentAt <= cleared);
  if (application.sourceUrl !== null || !waits || !gone) return feed;
  const last = feed.findLast((item) => item.kind === "cleared");
  return feed.map((item) =>
    item === last && item?.kind === "cleared" ? { ...item, wantsWords: true } : item,
  );
}
