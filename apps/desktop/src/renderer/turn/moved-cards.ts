// Keeps a press from what came up or moved on Your turn a moment before, as the sidebar keeps one from
// a row that moved (packages/ui, shift-guard.ts). The person aimed at what stood there, and a yes to
// an address, an answer or an approval they never read would count.
import { type RefObject, useLayoutEffect } from "react";
import { HOLD_MS } from "../workspace/more-menu.ts";

/** Marks a card or a row that is kept, with what it asks about where one element can ask anew. */
export const KEPT = "data-kept";
const CARDS = `[${KEPT}]`;
/** The style of this mark lets the pointer through (packages/ui, styles.css). The keys go on. */
const MOVED = "data-moved";
/** A smaller move leaves the button the person aims at under the pointer. */
const SLACK = 8;

/** Where a card stands on the screen, and what it asks about. */
export interface Stand {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly asks: string;
  /** How far its list was scrolled down then, and how far it could be. */
  readonly scrolled: number;
  readonly room: number;
}

const far = (by: number): boolean => Math.abs(by) > SLACK;

/** Whether a card that stood at `before`, or nowhere, is another thing under the pointer now. */
export function hasMoved(before: Stand | undefined, now: Stand): boolean {
  if (before === undefined || before.asks !== now.asks) return true;
  const down = now.y - before.y;
  // The person's own scroll can carry a card before the browser tells of it, in time for a press.
  // Where the list got shorter than it was scrolled, the browser scrolled it back, and not they.
  const own = before.scrolled > now.room + 1 ? 0 : now.scrolled - before.scrolled;
  const besideScroll = down + own;
  return far(now.x - before.x) || far(now.width - before.width) || (far(down) && far(besideScroll));
}

const standsIn = (list: HTMLElement) => {
  const scroll = { scrolled: list.scrollTop, room: list.scrollHeight - list.clientHeight };
  return new Map(
    [...list.querySelectorAll(CARDS)].map((card) => {
      const { x, y, width } = card.getBoundingClientRect();
      return [card, { x, y, width, asks: card.getAttribute(KEPT) ?? "", ...scroll }] as const;
    }),
  );
};

/** Watches the cards of `list` until what this gives is called. */
function keeps(list: HTMLElement): () => void {
  let stands: ReturnType<typeof standsIn> = new Map();
  const resting = new Map<Element, ReturnType<typeof setTimeout>>();
  const wakes = (card: Element) => {
    resting.delete(card);
    card.removeAttribute(MOVED);
  };
  const rests = (card: Element) => {
    clearTimeout(resting.get(card));
    card.setAttribute(MOVED, "");
    resting.set(card, setTimeout(wakes, HOLD_MS, card));
  };
  const look = () => {
    const now = standsIn(list);
    for (const [card, stand] of now) if (hasMoved(stands.get(card), stand)) rests(card);
    stands = now;
  };
  // It is told before the page is drawn, whatever part of the page drew itself anew.
  const drawn = new MutationObserver(look);
  drawn.observe(list, {
    attributes: true,
    // Its own mark moves nothing.
    attributeFilter: ["class", "style", "hidden", KEPT],
    characterData: true,
    childList: true,
    subtree: true,
  });
  const sized = new ResizeObserver(look);
  for (const part of [list, ...list.children]) sized.observe(part);
  // The person's own scroll moves the cards for them.
  const scrolled = () => (stands = standsIn(list));
  list.addEventListener("scroll", scrolled);
  look();
  return () => {
    drawn.disconnect();
    sized.disconnect();
    list.removeEventListener("scroll", scrolled);
    for (const timer of resting.values()) clearTimeout(timer);
  };
}

/** Keeps the cards and rows of `list` that carry KEPT, for as long as it is on the page. */
export function useMovedCards(list: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => (list.current === null ? undefined : keeps(list.current)), [list]);
}
