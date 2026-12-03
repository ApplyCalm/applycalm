// The forms a tab's page sent to a new window while the agent drove, which the tab refused
// (ARCHITECTURE §4.5), counted so the act in hand can tell that it led to one.
import type { WebContents } from "electron";

const refused = new WeakMap<WebContents, number>();

/** How many forms `page` has sent to a new window that its tab refused. */
export function postsRefused(page: WebContents): number {
  return refused.get(page) ?? 0;
}

/** Counts one more form `page` sent to a new window that its tab refused. */
export function refusePost(page: WebContents): void {
  refused.set(page, postsRefused(page) + 1);
}
