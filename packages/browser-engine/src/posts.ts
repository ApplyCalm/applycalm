// The forms a tab's page sent to a new window while the agent drove, which the tab refused
// (ARCHITECTURE §4.5), counted so the act in hand can tell that it led to one.
import { pressedFor, stands } from "./agent-press.ts";

const refused = new WeakMap<object, number>();

/** How many forms `page` has sent to a new window that its tab refused. */
export function postsRefused(page: object): number {
  return refused.get(page) ?? 0;
}

// The pages for which a worker's send was stopped, which no line of the feed shows.
const untold = new WeakSet<object>();

/**
 * Whether a send of a worker's was stopped for `page` that no act has told of, once. It may have
 * come between two acts. The person's own press in the page since answers it.
 */
export const workerStopped = (page: object): boolean => untold.delete(page) && stands(page);

/** Counts a send of a worker's that was stopped for `page`, as `refusePost` does a form. */
export function refuseWorkers(page: object): void {
  refusePost(page);
  for (const each of [page, pressedFor(page) ?? page]) untold.add(each);
}

/**
 * Counts one more form `page` sent that its tab refused, and counts it for the page whose button
 * the agent pressed too, so the act hears of what another tab tried for it.
 */
export function refusePost(page: object): void {
  for (const each of new Set([page, pressedFor(page) ?? page]))
    refused.set(each, postsRefused(each) + 1);
}
