// How a part of the feed stands by its neighbours, as T3 Code's timeline derives it
// (MessagesTimeline.logic.ts): when a run's fold is open, and which messages join.
import type { FeedItem } from "../preview/model.ts";

/** What a run's fold goes by. */
export interface Fold {
  readonly live: boolean;
  /** The person pressed Stop on it. Codex stopping by itself is a failure, and not this. */
  readonly stopped: boolean;
  /** No run came after it. */
  readonly latest: boolean;
}

/** A press of the person on a run's fold, and whether the run worked then. */
export interface Press {
  readonly live: boolean;
  readonly open: boolean;
}

/** Each run's fold, by the run's place in the feed. */
export function foldsOf(items: readonly FeedItem[]): ReadonlyMap<number, Fold> {
  const folds = new Map<number, Fold>();
  let run: number | undefined;
  for (const [index, item] of items.entries()) {
    const before = run === undefined ? undefined : folds.get(run);
    if (item.kind === "run") {
      if (run !== undefined && before !== undefined) folds.set(run, { ...before, latest: false });
      // A failed refresh leaves the end unknown. Keep presses with the unfinished turn.
      const live = item.live === true || item.seconds === null;
      folds.set(index, { live, stopped: false, latest: true });
      run = index;
    } else if (item.kind === "ended" && item.reason === "byPerson") {
      if (run !== undefined && before !== undefined) folds.set(run, { ...before, stopped: true });
    }
  }
  return folds;
}

/**
 * Whether a run's fold stands open. A run is open while it works and folds when it ends. One the
 * person stopped stays open until a newer run starts. A press on a finished fold is kept, and a
 * press on a working run is not, as T3 Code keeps only the folds the person opened.
 */
export const foldOpen = (fold: Fold, press: Press | undefined): boolean =>
  press !== undefined && press.live === fold.live
    ? press.open
    : fold.live || (fold.stopped && fold.latest);

/**
 * Whether a message's bubble has another bubble of the person right before it, and right after
 * it. A message's pictures stand before its bubble, so it joins only the message after it.
 */
export interface Join {
  readonly before: boolean;
  readonly after: boolean;
}

/** Whether the entry is a message of the person's with files. */
export const hasFiles = (item: FeedItem): boolean =>
  item.kind === "person" &&
  [item.pictures, item.documents, item.otherFiles].some((files) => (files?.length ?? 0) > 0);

/** A message with no mark of its own. One queued, or sent into a run, stands over its mark. */
const joinable = (item: FeedItem | undefined): boolean =>
  item?.kind === "person" && item.queued === undefined && item.steered === undefined;

/** The person's messages that stand one after another, by their place in the feed. */
export function joinsOf(items: readonly FeedItem[]): ReadonlyMap<number, Join> {
  const joins = new Map<number, Join>();
  for (const [index, item] of items.entries()) {
    if (!joinable(item)) continue;
    const next = items[index + 1];
    const before = !hasFiles(item) && joinable(items[index - 1]);
    const after = next !== undefined && joinable(next) && !hasFiles(next);
    if (before || after) joins.set(index, { before, after });
  }
  return joins;
}

/**
 * A key for each entry that it keeps while entries before it come and go, so a fold or a message
 * the person opened stays open: its kind and time, and its count among those of that kind and time.
 */
export function keysOf(items: readonly FeedItem[]): string[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const base = `${item.kind}-${item.at.getTime()}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return `${base}-${count}`;
  });
}
