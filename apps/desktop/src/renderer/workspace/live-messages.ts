// Where the feed shows each of the person's messages, as T3 Code's timeline does: a message stands
// before the run that read it, one sent into a run at work stands where that run read it, and a
// queued one stands at the end until a run takes it.
import type { JobView } from "../../shared/job.ts";
import type { FeedItem } from "../preview/model.ts";

type Sent = JobView["messages"][number];

/** The feed so far, and how many of the person's messages it shows. */
export interface Placed {
  readonly items: FeedItem[];
  readonly shown: number;
}

/**
 * A message, or the line of a clear, and the time it stands at. A message that `opens` a run stands
 * before that run's line.
 */
export interface MessageAt {
  readonly item: FeedItem;
  readonly at: string;
  readonly opens: boolean;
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
    const item = personItem(message);
    if (message.steeredAt !== undefined) return [{ item, at: message.steeredAt, opens: false }];
    const reader = runs.find((run) => run.id === message.run);
    return [{ item, at: reader?.startedAt ?? message.sentAt, opens: reader !== undefined }];
  });
  const lines = clears.map((at): MessageAt => {
    return { item: { kind: "cleared", at: new Date(at) }, at, opens: false };
  });
  return [...placed, ...lines].toSorted((one, other) =>
    one.at < other.at ? -1 : one.at > other.at ? 1 : 0,
  );
}

/** A message as the feed draws it. */
export function personItem(
  message: Sent,
  steering: readonly number[] = [],
): Extract<FeedItem, { kind: "person" }> {
  const { text, sentAt, pictures, documents, otherFiles, queued, steeredAt } = message;
  const onItsWay = queued !== undefined && steering.includes(queued);
  return {
    kind: "person",
    at: new Date(sentAt),
    text,
    ...(pictures.length === 0 ? {} : { pictures }),
    ...(documents === undefined ? {} : { documents }),
    ...(otherFiles === undefined ? {} : { otherFiles }),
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
 * run's line comes, that stand right before it.
 */
export function withMessages(
  places: readonly MessageAt[],
  placed: Placed,
  before?: string,
  line = false,
): Placed {
  const stands = ({ at, opens }: MessageAt) =>
    before === undefined || at < before || (line && opens && at === before);
  const later = places.findIndex((place, index) => index >= placed.shown && !stands(place));
  const shown = later === -1 ? places.length : later;
  const sent = places.slice(placed.shown, shown).map(({ item }) => item);
  return { items: [...placed.items, ...sent], shown };
}
