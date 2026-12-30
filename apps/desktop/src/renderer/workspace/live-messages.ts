// Where the feed shows each of the person's messages, as T3 Code's timeline does: a message stands
// before the run that read it, one sent into a run at work stands where that run read it, and a
// queued one stands at the end until a run takes it. The person's clears, "Edit from here" among them,
// split the feed into parts.
// Within one, messages stand in the order the store sets them aside in (core message-rewind.ts): by
// the run, how often its agent had spoken, and their turn. A time decides only between two words.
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

/** Where a run read a message: after how many of its agent's words, and its turn among such ones. */
interface ReadAt {
  readonly run: number;
  readonly words: number;
  readonly nth: number;
}

/**
 * A message, or the line of a clear, and where it stands: how many clears stand before it, its time
 * and, for a message, where it was `read`. The line of a clear, and what stands right over it, has
 * no such place and closes its part.
 */
export interface MessageAt {
  readonly part: number;
  readonly at: string;
  readonly item: FeedItem;
  readonly read?: ReadAt;
}

/**
 * Where an entry of `run` stands: its part, and how many of the agent's words stand before it, or
 * whether it is the next of them. A helper has no part, and a clear's line goes by its time there.
 */
export interface EntryPlace {
  readonly run: number;
  readonly part?: number | undefined;
  readonly words: number;
  readonly speaks: boolean;
}

/** The words before a run's own line, so that only the messages the run began with come first. */
const OPENING = -1;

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

/** The place of the line of `run`. */
export const lineAt = (clears: readonly Clear[], run: Pick<Run, "id">): EntryPlace => ({
  run: run.id,
  part: partOf(clears, run),
  words: OPENING,
  speaks: false,
});

/** The place of each of `entries`, the events of `run` with its helpers among them. */
export function entriesAt(
  clears: readonly Clear[],
  run: Run,
  entries: readonly object[],
): EntryPlace[] {
  const parts = partsOf(clears, run);
  const events = new Map<object, number>(run.events.map((event, index) => [event, index]));
  let words = 0;
  return entries.map((entry) => {
    const index = events.get(entry) ?? -1;
    const speaks = run.events[index]?.kind === "agent";
    const place = { run: run.id, part: parts[index], words, speaks };
    if (speaks) words += 1;
    return place;
  });
}

/**
 * What "Edit from here" makes of a message: set aside by the rewind that took it, or one the person
 * can edit from. A message /clear took is neither, and the words of another agent are none to edit.
 */
export function rewindOf(
  clears: readonly Clear[],
  { clear, editFrom, sentAt, by }: Sent,
): Pick<Extract<FeedItem, { kind: "person" }>, "aside" | "editFrom"> {
  const taken = clears.find(({ id }) => id === clear);
  if (taken?.from !== undefined) return { aside: taken.id };
  if (editFrom === undefined || by !== undefined) return {};
  return { editFrom: { message: editFrom, sentAt } };
}

/**
 * The part a message stands in: the one that ended with the clear that took it. A rewind leaves
 * what came before the message it was made on, and that stands over the rewind's line too.
 */
function partFor(clears: readonly Clear[], { clear, run }: Sent): number {
  const taken = clears.findIndex(({ id }) => id === clear);
  if (taken !== -1 && run === undefined) return taken;
  const after = clears.findIndex(({ from, run: last }) => from !== undefined && last >= (run ?? 0));
  return Math.min(clears.length, ...[taken, after].filter((part) => part !== -1));
}

/** Where a run read a message, and when. One that names no run stands where it was sent. */
function readAt(runs: readonly JobView["runs"][number][], message: Sent) {
  const { run, sentAt, steered } = message;
  if (run !== undefined) {
    const { words, nth, at } = steered ?? { words: OPENING, nth: 0, at: undefined };
    const reader = runs.find(({ id }) => id === run);
    return { at: at ?? reader?.startedAt ?? sentAt, read: { run, words, nth } };
  }
  const started = runs.filter(({ startedAt }) => startedAt <= sentAt);
  const going = started.find(({ events }) => events.some(({ at }) => at > sentAt));
  const around = going ?? started.at(-1);
  const said = around?.events.filter(({ kind, at }) => kind === "agent" && at <= sentAt) ?? [];
  return { at: sentAt, read: { run: around?.id ?? 0, words: said.length, nth: 0 } };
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
    const item = { ...personItem(message), ...rewindOf(clears, message) };
    const of = { item, part: partFor(clears, message) };
    // One still queued as it was set aside stood at the end, so it stays over the rewind's line.
    if (item.aside !== undefined && message.run === undefined)
      return [{ ...of, at: message.sentAt }];
    return [{ ...of, ...readAt(runs, message) }];
  });
  const lines = clears.map(({ id, at, from }, part): MessageAt => {
    const rewind = from === undefined ? {} : { rewind: id };
    const item: FeedItem = { kind: "cleared", at: new Date(at), ...rewind };
    return { item, part, at };
  });
  // What closes a part is in order as it comes, and so are the messages one run began with.
  return [...placed, ...lines].toSorted(
    (one, other) => one.part - other.part || byRead(one.read, other.read),
  );
}

/** The order of two places in one part. What was read nowhere closes the part. */
function byRead(one: ReadAt | undefined, other: ReadAt | undefined): number {
  if (one === undefined || other === undefined)
    return Number(one === undefined) - Number(other === undefined);
  return one.run - other.run || one.words - other.words || one.nth - other.nth;
}

/** A message as the feed draws it. */
export function personItem(
  message: Sent,
  steering: readonly number[] = [],
): Extract<FeedItem, { kind: "person" }> {
  const { text, sentAt, pictures, documents, otherFiles, fields, mentions } = message;
  const { queued, steered, by, writer = "deleted" } = message;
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
    ...(steered === undefined ? {} : { steered: true }),
    ...(by === undefined ? {} : { agentOf: writer }),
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

/** Whether a message or a clear's line stands before the entry at `at`, by its place if it has one. */
function standsBefore(of: MessageAt, at: string, entry?: EntryPlace): boolean {
  const { part, read } = of;
  if (entry?.part !== undefined && (read === undefined || part !== entry.part))
    return part < entry.part;
  if (entry === undefined || read === undefined) return of.at < at;
  if (read.run !== entry.run) return read.run < entry.run;
  if (read.words !== entry.words) return read.words < entry.words;
  return read.words === OPENING || entry.speaks || of.at < at;
}

/**
 * `placed` with the messages of `places` it does not show yet that stand before `before`, an entry
 * of a run or, with no place, a time alone. Without it, with all of them.
 */
export function withMessages(
  places: readonly MessageAt[],
  placed: Placed,
  before?: { readonly at: string; readonly place?: EntryPlace | undefined },
): Placed {
  const waits = (of: MessageAt) =>
    before !== undefined && !standsBefore(of, before.at, before.place);
  const later = places.findIndex((of, index) => index >= placed.shown && waits(of));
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
  const last = clears.at(-1);
  // One queued before a /clear waits for the turn that reads the posting. A rewind takes it.
  // No search is told what the agent of another application wrote.
  const isGone = ({ sentAt, clear, by }: Sent) =>
    clear !== undefined ||
    by !== undefined ||
    (last?.from === undefined && sentAt <= (last?.at ?? ""));
  const gone = last !== undefined && messages.every(isGone);
  if (application.sourceUrl !== null || !waits || !gone) return feed;
  const line = feed.findLast((item) => item.kind === "cleared");
  return feed.map((item) =>
    item === line && item?.kind === "cleared" ? { ...item, wantsWords: true } : item,
  );
}
