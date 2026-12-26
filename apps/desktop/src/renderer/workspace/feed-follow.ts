// How the feed keeps its place: on its newest entry until the person reads back, still while
// find holds it, and at the entry a mark of the rail goes to.
import { createContext, type RefObject } from "react";
import { lessMotion } from "../choices.ts";
import { roomAbove } from "./rail-view.ts";

// Within this distance of the end the feed follows its newest entry, as T3 Code's timeline does.
const FOLLOW_PX = 40;

export interface Followed {
  /**
   * Goes to the newest entry in a smooth move, at once under reduced motion, and follows it
   * again, as the person asks with Scroll to end.
   */
  readonly toEnd: (source: "entry" | "button") => void;
  /** While held the feed stays where it is as it grows, as T3 Code's timeline does under find. */
  readonly hold: (on: boolean) => void;
  /** Brings `entry` under the feed's top and stops following, as a press on the rail asks. */
  readonly goTo: (entry: Element) => void;
  /**
   * The person's press is about to change an entry's size. The feed stays where they pressed
   * for that change, also on its way elsewhere, and follows on only if its end is within reach.
   */
  readonly keep: (followLive: boolean) => void;
  readonly revealStep: (step: HTMLElement) => void;
  /** Told after each change of the entries, before the next change can come. */
  readonly settle: () => void;
  readonly stop: () => void;
}

/** The feed owns the scroll when a button changes its entry's size. */
export const FeedPosition = createContext<RefObject<Followed | undefined> | null>(null);
/** `keep` of the feed an entry is in, for a button of the entry that changes its size. */
export type Keep = (kind: "message" | "liveRun" | "finishedRun") => void;
export const KeepPlace = createContext<Keep>(() => undefined);

/** Where the feed stands with `entry` under its top, clear of the find bar when that is open. */
function placeOf(feed: HTMLElement, entry: Element): number {
  const down = entry.getBoundingClientRect().top - feed.getBoundingClientRect().top;
  const top = feed.scrollTop + down - roomAbove(feed);
  return Math.max(0, Math.min(top, feed.scrollHeight - feed.clientHeight));
}

/**
 * The whole pixel at or before the feed's true end. That end can fall between two pixels:
 * scrollHeight rounds it, and a feed placed past it was pulled back a pixel in some runs.
 */
function endOf(feed: HTMLElement): number {
  const list = feed.firstElementChild;
  if (list === null) return 0;
  const end = list.getBoundingClientRect().height - feed.getBoundingClientRect().height;
  return Math.max(0, Math.floor(end));
}

const moves = (): ScrollBehavior => (lessMotion() ? "auto" : "smooth");

/** The feed's place: whether it follows its end, is held by find, or is on its way to an entry. */
function placeIn(feed: HTMLElement, onFollow: (following: boolean) => void) {
  const now = { following: true, held: false, going: false };
  let placed: number | undefined;
  let height = 0;
  // A person who reads back keeps their place when an entry above them changes, and so does a
  // feed that find holds, by Chromium's anchoring. It is set on the list, as a change on the feed
  // itself leaves Chromium the entry it held before, and the next step then moved the feed.
  const anchor = () => {
    const list = feed.firstElementChild;
    if (!(list instanceof HTMLElement)) return;
    list.style.overflowAnchor = now.held || !now.following ? "auto" : "";
  };
  // A feed that stops following forgets where toEnd put it, as it may grow before it follows
  // again and stop on that old pixel, far from its new end.
  const follow = (following: boolean) => {
    if (following !== now.following) onFollow(following);
    now.following = following;
    if (!following) placed = undefined;
    anchor();
  };
  const toEnd = () => {
    if (!now.following || feed.firstElementChild === null) return;
    feed.scrollTop = endOf(feed);
    placed = feed.scrollTop;
    height = feed.clientHeight;
  };
  // As the message box shrinks the browser moves the taller feed up and its foot stays. The resize
  // in the same frame places it, so an entry that came meanwhile is no sign of reading back.
  const grown = () =>
    placed !== undefined &&
    feed.clientHeight > height &&
    Math.abs(feed.scrollTop + feed.clientHeight - placed - height) <= 1;
  // The scroll event of toEnd can arrive after the feed grew again. The feed is still where
  // toEnd put it, so the person did not scroll back. A person who comes back there follows again.
  // On its way to an entry the feed passes the end's 40 px, and does not follow again there. On
  // its way to the end it is far from it, and follows all the same.
  const read = () => {
    if (now.going) return;
    if (!now.held && now.following && (feed.scrollTop === placed || grown())) return;
    follow(feed.scrollHeight - feed.scrollTop - feed.clientHeight <= FOLLOW_PX);
  };
  // After a change the person's press made, the feed is where they left it, whatever toEnd did.
  const keep = () => {
    placed = undefined;
    read();
  };
  // An answered card folds, and Chromium pulls the feed up to its new end. The scroll event for
  // that can come after the next entry, and would then look like a person who read back.
  const settle = () => {
    if (placed === undefined || now.going || now.held) return;
    if (endOf(feed) - feed.scrollTop < 1) placed = feed.scrollTop;
  };
  // An entry just taller than the feed can land close enough to follow again on the next resize.
  const openAt = (top: number) => {
    follow(false);
    const limit = feed.scrollHeight - feed.clientHeight - FOLLOW_PX - 1;
    feed.scrollTop = Math.max(0, Math.min(top, limit));
  };
  const revealStep = (step: HTMLElement) => {
    if (!now.following || now.held) return step.scrollIntoView({ block: "nearest" });
    const top = step.getBoundingClientRect().top - feed.getBoundingClientRect().top;
    // Follow new activity unless doing so would hide the label the person just pressed.
    if (top >= endOf(feed) - feed.scrollTop) return toEnd();
    follow(false);
    step.scrollIntoView({ block: "nearest" });
    openAt(feed.scrollTop);
  };
  return { now, anchor, follow, toEnd, read, keep, settle, revealStep, openAt };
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

/** Where a press sends the feed. */
interface Press {
  /** The place, read again when a scroll ends, as the feed may have grown on the way. */
  place?: () => number;
  /** Where the place was as the feed set off. */
  aim?: number;
  /** A press on Scroll to end, whose feed follows its newest entry once there. */
  end: boolean;
  /** The end of a scroll from before the press is still to come. */
  owed: boolean;
}

/** The press the feed is on its way for, and the scroll that carries it there. */
function pressOf(feed: HTMLElement, owed: () => boolean) {
  const press: Press = { end: false, owed: false };
  return {
    press,
    there: () => press.place === undefined || Math.abs(press.place() - feed.scrollTop) < 1,
    // The feed can grow in the frame it arrives in, and is then short of its new end only.
    arrived: () => press.aim !== undefined && Math.abs(press.aim - feed.scrollTop) < 1,
    send: (place: () => number, end: boolean, behavior: ScrollBehavior) => {
      const aim = place();
      Object.assign(press, { place, aim, end, owed: owed() });
      feed.scrollTo({ top: aim, behavior });
    },
    // Chromium drops a wheel's turn during a move and goes on with the move.
    halt: () => feed.scrollTo({ top: feed.scrollTop, behavior: "instant" }),
  };
}

/**
 * Stops a move to the end where it is, for a person who turns the wheel, scrolls or opens find
 * on the way. Within 40 px of the end the feed follows from where it stands.
 */
function stopOf(place: ReturnType<typeof placeIn>, sent: ReturnType<typeof pressOf>) {
  return () => {
    if (!place.now.going || !sent.press.end) return;
    sent.halt();
    place.now.going = false;
    place.read();
  };
}

/** Stops a move to the end or to an entry where it is, for a press on an entry on the way. */
function haltMove(place: ReturnType<typeof placeIn>, sent: ReturnType<typeof pressOf>): void {
  if (!place.now.going) return;
  sent.halt();
  place.now.going = false;
  place.read();
}

// The cards that ask for a yes: a permission, and the site of the form.
const ASKS = '[data-part="approval"], [data-part="site-ask"]';

/**
 * A tall card opens at its heading. A card that fits can still need that space after a resize,
 * unless the person has since sent a message below it.
 */
function cardsOf(feed: HTMLElement, place: ReturnType<typeof placeIn>) {
  let last: { readonly card: Element; at?: number | "away" | undefined } | undefined;
  const passed = new WeakSet<Element>();
  return {
    /** Gives whether the feed now stands at the start of a card. */
    open: () => {
      const card = [...feed.querySelectorAll(ASKS)].at(-1);
      if (card !== last?.card) last = card && { card };
      if (last === undefined || passed.has(last.card)) return false;
      const start = placeOf(feed, last.card);
      if (start + roomAbove(feed) >= endOf(feed)) {
        if (last.at === feed.scrollTop) place.follow(true);
        last.at = undefined;
      } else if (last.at !== undefined && last.at !== feed.scrollTop) last.at = "away";
      else if (last.at !== undefined || place.now.following) {
        place.openAt(start);
        last.at = feed.scrollTop;
        return true;
      }
      return false;
    },
    leave: () => {
      if (last !== undefined) last.at = "away";
    },
    pass: () => {
      // Several cards can wait together. Find can keep the observer from seeing any of them.
      for (const card of feed.querySelectorAll(ASKS)) passed.add(card);
    },
  };
}

/**
 * Answers each change of the feed's size: a feed that follows goes to its end, and one that
 * does not reads its place again, as a taller window or a folded run can bring the end into view
 * with no scroll. After `keep`, the next change is of the person's own press, and moves nothing.
 */
function sizesOf(
  feed: HTMLElement,
  place: ReturnType<typeof placeIn>,
  sent: ReturnType<typeof pressOf>,
) {
  const { now, toEnd, read } = place;
  const cards = cardsOf(feed, place);
  // The press whose change is waited for, counted from 1, and 0 with none.
  let kept = 0;
  let presses = 0;
  const sizes = new ResizeObserver(() => {
    if (kept > 0) {
      cards.leave();
      place.keep();
    } else if (now.held || now.going || !cards.open()) {
      if (now.following && !now.held) toEnd();
      else read();
    }
    kept = 0;
  });
  sizes.observe(feed);
  for (const child of feed.children) sizes.observe(child);
  return {
    keep: (followLive: boolean) => {
      if (followLive && now.following && !now.going && !now.held) return;
      haltMove(place, sent);
      presses += 1;
      const press = presses;
      kept = press;
      // A press that changes no size leaves nothing to keep, and the next entry is followed. The
      // wait ends its own press only: a later press is still to be answered.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (kept === press) kept = 0;
        }),
      );
    },
    pass: cards.pass,
    stop: () => sizes.disconnect(),
  };
}

function listenToScroll(
  feed: HTMLElement,
  scrolled: () => void,
  arrive: () => void,
  stopMove: () => void,
) {
  feed.addEventListener("scroll", scrolled);
  feed.addEventListener("scrollend", arrive);
  feed.addEventListener("wheel", stopMove, { passive: true });
  return () => {
    feed.removeEventListener("scroll", scrolled);
    feed.removeEventListener("scrollend", arrive);
    feed.removeEventListener("wheel", stopMove);
  };
}

/**
 * Keeps the feed on its newest entry as it grows, until the person scrolls back from it, and
 * tells `onFollow` each time that changes.
 */
export function followNewest(feed: HTMLElement, onFollow: (following: boolean) => void): Followed {
  const place = placeIn(feed, onFollow);
  const { now, anchor, follow, toEnd, read } = place;
  const ends = endsOf(feed);
  const sent = pressOf(feed, ends.owed);
  const { press, there, arrived, send } = sent;
  const stopMove = stopOf(place, sent);
  const landed = () => {
    const toNewest = now.going && press.end && !now.held;
    now.going = false;
    // A move stops on the pixel the scroll rounds to, and following takes the whole one.
    if (toNewest) toEnd();
    else read();
  };
  const arrive = () => {
    ends.ended();
    const short = now.going && !there();
    // One end may be of a scroll from before the press. With the feed short of the entry it is
    // taken for that one, and the next end is the press's own.
    if (short && press.owed) press.owed = false;
    // A scroll that ends short of the end is the person's, by a key or the bar.
    else if (short && press.end && !arrived()) stopMove();
    else landed();
  };
  const scrolled = () => {
    ends.scrolled();
    read();
  };
  const sizes = sizesOf(feed, place, sent);
  const stopListening = listenToScroll(feed, scrolled, arrive, stopMove);
  return {
    revealStep: (step) => {
      haltMove(place, sent);
      place.revealStep(step);
    },
    toEnd: (source) => {
      if (source === "entry") sizes.pass();
      follow(true);
      now.going = moves() === "smooth" && Math.abs(endOf(feed) - feed.scrollTop) >= 1;
      // An entry that grows on the way is followed at once, by the sizes above.
      if (now.going) send(() => endOf(feed), true, "smooth");
      else toEnd();
    },
    hold: (on) => {
      now.held = on;
      anchor();
      // A feed let go at its end goes to its newest entry, which came while it was held.
      if (on) stopMove();
      else if (now.following) toEnd();
      else read();
    },
    goTo: (entry) => {
      follow(false);
      // A feed already there sends no scroll, so nothing would end the wait. It is still placed,
      // which stops a move that an earlier press began.
      now.going = Math.abs(placeOf(feed, entry) - feed.scrollTop) >= 1;
      send(() => placeOf(feed, entry), false, now.going ? moves() : "instant");
      if (!now.going) read();
    },
    keep: sizes.keep,
    settle: place.settle,
    stop: () => {
      sizes.stop();
      stopListening();
    },
  };
}
