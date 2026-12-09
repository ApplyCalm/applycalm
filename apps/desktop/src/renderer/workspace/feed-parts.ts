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
      folds.set(index, { live: item.live === true, stopped: false, latest: true });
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

/** Whether a message of the person has another right before it, and right after it. */
export interface Join {
  readonly before: boolean;
  readonly after: boolean;
}

/** The person's messages that stand one after another, by their place in the feed. */
export function joinsOf(items: readonly FeedItem[]): ReadonlyMap<number, Join> {
  const joins = new Map<number, Join>();
  for (const [index, item] of items.entries()) {
    if (item.kind !== "person") continue;
    const before = items[index - 1]?.kind === "person";
    const after = items[index + 1]?.kind === "person";
    if (before || after) joins.set(index, { before, after });
  }
  return joins;
}
