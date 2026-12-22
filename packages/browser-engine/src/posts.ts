// The forms a tab's page sent to a new window while the agent drove, which the tab refused
// (ARCHITECTURE §4.5), counted so the act in hand can tell that it led to one.
import { pressedFor } from "./agent-press.ts";

const refused = new WeakMap<object, number>();

/** How many forms `page` has sent to a new window that its tab refused. */
export function postsRefused(page: object): number {
  return refused.get(page) ?? 0;
}

/**
 * Counts one more form `page` sent that its tab refused, and counts it for the page whose button
 * the agent pressed too, so the act hears of what another tab tried for it.
 */
export function refusePost(page: object): void {
  for (const each of new Set([page, pressedFor(page) ?? page]))
    refused.set(each, postsRefused(each) + 1);
}
