// Whether another tab fits, and what the state of the tabs tells of that (ARCHITECTURE §4.5).
import type { WebContents, WindowOpenHandlerResponse } from "electron";
import { MOST_TABS } from "./most-tabs.ts";
import { mayPost, pressedAfter } from "./presses.ts";
import type { TabViews } from "./tab-views.ts";

/** Whether no more tab fits. One for a form `held` for Send it may be one more than the most. */
export const isFull = ({ views }: Pick<TabViews, "views">, held = false): boolean =>
  views.length >= MOST_TABS + (held ? 1 : 0);

// How often a press of the person's in some tabs opened nothing, as no more fit.
const turnedAway = new WeakMap<TabViews, number>();
// When that was last told of each page, as one may try again and again after one press.
const toldAt = new WeakMap<WebContents, number>();

/** What the state of `tabs` tells of the room for more. */
export function roomOf(tabs: TabViews): { readonly full?: true; readonly turnedAway?: number } {
  const times = turnedAway.get(tabs);
  return {
    ...(isFull(tabs) ? { full: true } : {}),
    ...(times === undefined ? {} : { turnedAway: times }),
  };
}

/**
 * Opens no tab for `page`, as none fits. A press of the person's would then seem to do nothing, so
 * `report` tells of it, once for each press.
 */
export function opensNone(
  tabs: TabViews,
  page: WebContents,
  report: () => void,
): WindowOpenHandlerResponse {
  const now = Date.now();
  if (mayPost(page, now) && pressedAfter(page, toldAt.get(page) ?? -Infinity)) {
    toldAt.set(page, now);
    turnedAway.set(tabs, (turnedAway.get(tabs) ?? 0) + 1);
    report();
  }
  return { action: "deny" };
}
