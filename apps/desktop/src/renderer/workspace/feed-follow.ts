// How the feed keeps its place: on its newest entry until the person reads back, still while
// find holds it, and at the entry a mark of the rail goes to.
import { roomAbove } from "./rail-view.ts";

// Within this distance of the end the feed follows its newest entry, as T3 Code's timeline does.
const FOLLOW_PX = 40;

export interface Followed {
  /** Goes to the newest entry and follows it again, as the person asks with Scroll to end. */
  readonly toEnd: () => void;
  /** While held the feed stays where it is as it grows, as T3 Code's timeline does under find. */
  readonly hold: (on: boolean) => void;
  /** Brings `entry` under the feed's top and stops following, as a press on the rail asks. */
  readonly goTo: (entry: Element) => void;
  readonly stop: () => void;
}

/** Where the feed stands with `entry` under its top, clear of the find bar when that is open. */
function placeOf(feed: HTMLElement, entry: Element): number {
  const down = entry.getBoundingClientRect().top - feed.getBoundingClientRect().top;
  const top = feed.scrollTop + down - roomAbove(feed);
  return Math.max(0, Math.min(top, feed.scrollHeight - feed.clientHeight));
}

const moves = (): ScrollBehavior =>
  matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/** The feed's place: whether it follows its end, is held by find, or is on its way to an entry. */
function placeIn(feed: HTMLElement, onFollow: (following: boolean) => void) {
  const now = { following: true, held: false, going: false };
  let placed: number | undefined;
  // A person who reads back keeps their place when an entry above them changes, and so does a
  // feed that find holds, by Chromium's anchoring.
  const anchor = () => {
    feed.style.overflowAnchor = now.held || !now.following ? "auto" : "";
  };
  const follow = (following: boolean) => {
    if (following !== now.following) onFollow(following);
    now.following = following;
    anchor();
  };
  // The true end can fall between two pixels. scrollHeight rounds it, and a feed placed past it
  // was pulled back a pixel in some runs, so the feed takes the whole pixel at or before it.
  const toEnd = () => {
    const list = feed.firstElementChild;
    if (!now.following || list === null) return;
    const end = list.getBoundingClientRect().height - feed.getBoundingClientRect().height;
    feed.scrollTop = Math.max(0, Math.floor(end));
    placed = feed.scrollTop;
  };
  // The scroll event of toEnd can arrive after the feed grew again. The feed is still where
  // toEnd put it, so the person did not scroll back. A person who comes back there follows again.
  // On its way to an entry the feed passes the end's 40 px, and does not follow again there.
  const read = () => {
    if (now.going || (!now.held && now.following && feed.scrollTop === placed)) return;
    follow(feed.scrollHeight - feed.scrollTop - feed.clientHeight <= FOLLOW_PX);
  };
  return { now, anchor, follow, toEnd, read };
}

/**
 * Whether the end of a scroll is still to come: the feed moved and its scroll was not told yet,
 * or was told and has not ended. Such an end can reach a press that came after its scroll.
 */
function endsOf(feed: HTMLElement) {
  const heard = { top: feed.scrollTop, open: false };
  return {
    scrolled: () => {
      heard.top = feed.scrollTop;
      heard.open = true;
    },
    ended: () => {
      heard.open = false;
    },
    owed: () => heard.open || heard.top !== feed.scrollTop,
  };
}

/**
 * Keeps the feed on its newest entry as it grows, until the person scrolls back from it, and
 * tells `onFollow` each time that changes.
 */
export function followNewest(feed: HTMLElement, onFollow: (following: boolean) => void): Followed {
  const { now, anchor, follow, toEnd, read } = placeIn(feed, onFollow);
  const ends = endsOf(feed);
  const press: { to?: Element; owed: boolean } = { owed: false };
  const there = () =>
    press.to === undefined || Math.abs(placeOf(feed, press.to) - feed.scrollTop) < 1;
  const arrive = () => {
    ends.ended();
    // One end may be of a scroll from before the press. With the feed short of the entry it is
    // taken for that one, and the next end is the press's own.
    if (now.going && press.owed && !there()) {
      press.owed = false;
      return;
    }
    now.going = false;
    read();
  };
  const scrolled = () => {
    ends.scrolled();
    read();
  };
  // A taller window or a folded run can bring the end into view with no scroll, so a feed that
  // does not follow reads its place again.
  const sizes = new ResizeObserver(() => (now.following && !now.held ? toEnd() : read()));
  sizes.observe(feed);
  for (const child of feed.children) sizes.observe(child);
  feed.addEventListener("scroll", scrolled);
  feed.addEventListener("scrollend", arrive);
  return {
    toEnd: () => {
      now.going = false;
      follow(true);
      toEnd();
    },
    hold: (on) => {
      now.held = on;
      anchor();
      if (on) return;
      // A feed let go at its end goes to its newest entry, which came while it was held.
      if (now.following) toEnd();
      else read();
    },
    goTo: (entry) => {
      const top = placeOf(feed, entry);
      follow(false);
      // A feed already there sends no scroll, so nothing would end the wait. It is still placed,
      // which stops a move that an earlier press began.
      now.going = Math.abs(top - feed.scrollTop) >= 1;
      press.to = entry;
      press.owed = now.going && ends.owed();
      feed.scrollTo({ top, behavior: now.going ? moves() : "instant" });
      if (!now.going) read();
    },
    stop: () => {
      sizes.disconnect();
      feed.removeEventListener("scroll", scrolled);
      feed.removeEventListener("scrollend", arrive);
    },
  };
}
