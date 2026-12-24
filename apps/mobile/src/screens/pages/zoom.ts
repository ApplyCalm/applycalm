// Where the pages of a PDF stand on the screen and how they move as the person zooms. Every length
// grows with the zoom, the room around a page too, so a point keeps its place under the finger.
import { SPACE } from "../../theme/tokens.ts";

export const ZOOMS = [1, 1.5, 2, 3] as const;
/** What a double tap goes to, from whole pages. */
const CLOSE = 2;
/** The shape of a page the computer has not drawn yet: an A4 sheet's. */
const SHEET = 297 / 210;

export interface Placed {
  readonly number: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The pages under one another. `shapes` holds the height of the drawn ones over their width. */
export function placed(
  count: number,
  shapes: ReadonlyMap<number, number>,
  { width, zoom }: { readonly width: number; readonly zoom: number },
) {
  const room = SPACE.m * zoom;
  const side = Math.max(0, width * zoom - room * 2);
  const likely = shapes.get(1) ?? SHEET;
  const pages: Placed[] = [];
  let top = room;
  for (let number = 1; number <= count; number += 1) {
    const height = side * (shapes.get(number) ?? likely);
    pages.push({ number, top, width: side, height });
    top += height + room;
  }
  return { pages, room, height: top };
}

/** The pages with a part between `from` and `to`. */
export const pagesIn = (pages: readonly Placed[], from: number, to: number): number[] =>
  pages.filter(({ top, height }) => top < to && top + height > from).map(({ number }) => number);

/** The page the person reads: the last one that begins above the middle of the view. */
export const pageAt = (pages: readonly Placed[], middle: number): number =>
  pages.findLast(({ top }) => top <= middle)?.number ?? 1;

/** Where a side scrolls to after a zoom, so that what lay at `focus` in the view stays there. */
export const kept = (offset: number, focus: number, by: number): number =>
  Math.max(0, (offset + focus) * by - focus);

/** The next zoom in `direction`, or undefined where there is none. */
export const stepped = (zoom: number, direction: "in" | "out"): number | undefined =>
  direction === "in"
    ? ZOOMS.find((other) => other > zoom)
    : ZOOMS.findLast((other) => other < zoom);

/** A double tap goes close, and from there back to whole pages. */
export const toggled = (zoom: number): number => (zoom === 1 ? CLOSE : 1);
