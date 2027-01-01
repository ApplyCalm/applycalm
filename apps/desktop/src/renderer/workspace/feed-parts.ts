// How a part of the feed stands by its neighbours, as T3 Code's timeline derives it
// (MessagesTimeline.logic.ts): when a run's fold is open and what it hides, and which messages join.
import type { HelperRow } from "../preview/helper-row.ts";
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

/** Whether a run may still be at work, as after a failed refresh, which leaves its end unknown. */
export const works = (item: FeedItem): boolean =>
  item.kind === "run" && (item.live === true || item.seconds === null);

/** Each run's fold, by the run's place in the feed. */
export function foldsOf(items: readonly FeedItem[]): ReadonlyMap<number, Fold> {
  const folds = new Map<number, Fold>();
  let run: number | undefined;
  for (const [index, item] of items.entries()) {
    const before = run === undefined ? undefined : folds.get(run);
    if (item.kind === "run") {
      if (run !== undefined && before !== undefined) folds.set(run, { ...before, latest: false });
      folds.set(index, { live: works(item), stopped: false, latest: true });
      run = index;
    } else if (item.kind === "ended" && (item.reason === "byPerson" || item.reason === "forced")) {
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

const STAYS: ReadonlySet<HelperRow["state"]> = new Set(["asking", "working", "failed"] as const);

/** Whether a folded run still shows the helper. The person asked for the answer of their own. */
const stays = ({ state, forPerson }: HelperRow): boolean => forPerson === true || STAYS.has(state);

/**
 * The places of the runs that stand open after the person's `presses`, kept by the run's key, and of
 * the helpers a folded run hides with its steps, as T3 Code hides those that are over.
 */
export function foldStates(
  items: readonly FeedItem[],
  folds: ReadonlyMap<number, Fold>,
  presses: ReadonlyMap<string, Press>,
): { readonly open: ReadonlySet<number>; readonly hidden: ReadonlySet<number> } {
  const open = new Set<number>();
  const hidden = new Set<number>();
  const keys = keysOf(items);
  let folded = false;
  for (const [index, item] of items.entries()) {
    const fold = folds.get(index);
    if (fold !== undefined) {
      folded = !foldOpen(fold, presses.get(keys[index] ?? ""));
      if (!folded) open.add(index);
    } else if (folded && item.kind === "helper" && !stays(item)) hidden.add(index);
  }
  return { open, hidden };
}

/**
 * Whether a message's bubble has another bubble of the person right before it, and right after
 * it. A message's files and fields stand before its bubble, so it joins only the message after it.
 */
export interface Join {
  readonly before: boolean;
  readonly after: boolean;
}

/** Whether the entry is a message of the person's with something that stands over its bubble. */
export const hasFiles = (item: FeedItem): boolean =>
  item.kind === "person" &&
  [item.pictures, item.documents, item.otherFiles, item.fields, item.mentions].some(
    (files) => (files?.length ?? 0) > 0,
  );

/**
 * A message with no mark of its own. One queued, sent into a run or written by another agent stands
 * over its mark.
 */
const joinable = (item: FeedItem | undefined): boolean =>
  item?.kind === "person" &&
  item.queued === undefined &&
  item.steered === undefined &&
  item.agentOf === undefined;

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

/** Where an entry stands among those set aside around it. */
export interface Aside {
  /** It is the first of them. */
  readonly first: boolean;
  /** The next entry is set aside too. */
  readonly on: boolean;
}

/**
 * The entries an "Edit from here" set aside, by their place in the feed, and how each stands among
 * its neighbours on screen, so without the `hidden` ones.
 */
export function asidesOf(
  items: readonly FeedItem[],
  hidden: ReadonlySet<number>,
): ReadonlyMap<number, Aside> {
  const asides = new Map<number, Aside>();
  let before: number | undefined;
  for (const [index, item] of items.entries()) {
    if (hidden.has(index)) continue;
    if (!("aside" in item) || item.aside === undefined) {
      before = undefined;
      continue;
    }
    if (before !== undefined)
      asides.set(before, { first: asides.get(before)?.first === true, on: true });
    asides.set(index, { first: before === undefined, on: false });
    before = index;
  }
  return asides;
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

/**
 * How many entries the person made by a press or by what they sent: a message, an ask to a helper
 * and a return to an earlier message. Agent activity alone must not pull a reader to the end.
 */
export const ownEntries = (items: readonly FeedItem[]): number =>
  items.filter(
    (item) =>
      item.kind === "person" ||
      (item.kind === "helper" && item.forPerson === true) ||
      (item.kind === "cleared" && item.rewind !== undefined),
  ).length;
