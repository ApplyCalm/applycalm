// Which tabs' scripts can run or tell each other's, so a press in one can make another send its form
// (ARCHITECTURE §4.4, layer 3). A change here is the owner's to read line by line (rule 28).
import type { WebContents } from "electron";
import { framesOf } from "./frames.ts";
import { siteOf } from "./guard/site.ts";

// The page of each tab, from when it is made until it is gone.
const open = new Set<WebContents>();

/** Counts `page` among those a press can reach, until it is gone. */
export function watchReach(page: WebContents): void {
  open.add(page);
  page.once("destroyed", () => open.delete(page));
}

/** Whether a frame of `opener` opened `page`, and `page` can still reach it. */
function openedBy(page: WebContents, opener: WebContents): boolean {
  const from = page.isDestroyed() ? null : page.opener;
  if (from === null) return false;
  return framesOf(opener).some(({ frameTreeNodeId }) => frameTreeNodeId === from.frameTreeNodeId);
}

/** Whether both show pages of one site, which can tell each other to send with no window between. */
function sharesSite(one: WebContents, other: WebContents): boolean {
  if (one.isDestroyed() || other.isDestroyed()) return false;
  const site = siteOf(one.getURL());
  return site !== undefined && site === siteOf(other.getURL());
}

const linked = (one: WebContents, other: WebContents): boolean =>
  openedBy(one, other) || openedBy(other, one) || sharesSite(one, other);

/**
 * The other pages whose scripts those of `page` can reach: the one that opened it, each one it
 * opened, those of its own site, and theirs in turn.
 */
export function reachedFrom(page: WebContents): readonly WebContents[] {
  const reached = new Set([page]);
  // A set gives the pages added while it is read too.
  for (const from of reached) for (const each of open) if (linked(from, each)) reached.add(each);
  return [...reached].filter((each) => each !== page);
}
