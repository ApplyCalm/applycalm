// What the rail reads from the page: which marks' turns are in view, the mark in hand, and
// whether the feed stands at its end (T3 Code's refreshMinimap in MessagesTimeline.tsx).
import { currentOf, lit, type RailMark, UNDER_TOP } from "./rail.ts";

export interface Seen {
  readonly lit: readonly boolean[];
  /** The mark Previous turn and Next turn step from. */
  readonly current: number | undefined;
  readonly atEnd: boolean;
}

export const NOT_SEEN: Seen = { lit: [], current: undefined, atEnd: true };

/** The room a jump leaves above its entry: T3 Code's 24 px, or the find bar's while it is open. */
export function roomAbove(feed: HTMLElement): number {
  const kept = Number.parseFloat(getComputedStyle(feed).scrollPaddingTop);
  return Math.max(UNDER_TOP, Number.isNaN(kept) ? 0 : kept);
}

function seenIn(feed: HTMLElement, marks: readonly RailMark[]): Seen {
  const view = feed.getBoundingClientRect();
  const entries = marks.map(({ index }) => {
    const box = feed.firstElementChild?.children[index]?.getBoundingClientRect();
    return {
      top: (box?.top ?? Number.NaN) - view.top,
      bottom: (box?.bottom ?? Number.NaN) - view.top,
    };
  });
  return {
    lit: lit(
      entries.map((entry) => entry.top),
      { top: 0, bottom: view.height },
    ),
    // What ends in the room a jump leaves is behind, or Next turn would go to the same entry.
    current: currentOf(entries, {
      top: roomAbove(feed) + 1,
      bottom: view.height,
    }),
    // The true end, and not the 40 px where the feed follows: Next turn still moves inside those.
    atEnd: feed.scrollHeight - feed.scrollTop - feed.clientHeight <= 1,
  };
}

const same = (one: Seen, other: Seen): boolean =>
  one.current === other.current &&
  one.atEnd === other.atEnd &&
  one.lit.length === other.lit.length &&
  one.lit.every((value, index) => value === other.lit[index]);

/**
 * Tells `onSeen` what the rail sees of the feed now, and again when a scroll or a change of size
 * changes it, once a frame. It returns how to stop.
 */
export function watchSeen(
  feed: HTMLElement,
  marks: readonly RailMark[],
  onSeen: (seen: Seen) => void,
): () => void {
  let frame: number | undefined;
  let last: Seen | undefined;
  const read = () => {
    frame = undefined;
    const now = seenIn(feed, marks);
    if (last !== undefined && same(last, now)) return;
    last = now;
    onSeen(now);
  };
  const ask = () => {
    frame ??= requestAnimationFrame(read);
  };
  const sizes = new ResizeObserver(ask);
  sizes.observe(feed);
  if (feed.firstElementChild !== null) sizes.observe(feed.firstElementChild);
  feed.addEventListener("scroll", ask, { passive: true });
  read();
  return () => {
    sizes.disconnect();
    feed.removeEventListener("scroll", ask);
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
}
