// Where a tab's view sits: in the browser pane, or at the size of the person's phone while it
// holds the tab, so a form shows as wide as the phone's screen (ARCHITECTURE §8).
import type { Rectangle } from "electron";

/** The size of the phone's view of a tab, in the page's own pixels. */
export interface PhoneSize {
  readonly width: number;
  readonly height: number;
}

/** Narrower or lower than this, a page shows no form anyone can fill. */
const LEAST = 200;

/**
 * The view of a tab a phone of `size` holds, whose page is at `zoom`: in the middle of `pane`, and
 * no larger, or where it was `before` while the app shows no browser.
 */
export function phoneBounds(
  { width, height }: PhoneSize,
  zoom: number,
  pane: Rectangle | undefined,
  before: Rectangle,
): Rectangle {
  const wide = Math.round(Math.max(width, LEAST) * zoom);
  const high = Math.round(Math.max(height, LEAST) * zoom);
  if (pane === undefined) return { x: before.x, y: before.y, width: wide, height: high };
  const fits = Math.min(wide, pane.width);
  const x = pane.x + Math.round((pane.width - fits) / 2);
  return { x, y: pane.y, width: fits, height: Math.min(high, pane.height) };
}
