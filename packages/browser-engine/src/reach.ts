// Which tabs' scripts can run or tell each other's, so a press in one can make another send its form
// (ARCHITECTURE §4.4, layer 3). A change here is the owner's to read line by line (rule 28).
import type { WebContents, WebFrameMain } from "electron";
import { framesOf } from "./frames.ts";
import { siteOf } from "./guard/site.ts";

// The page of each tab, from when it is made until it is gone.
const open = new Set<WebContents>();

// Pages that opened each other stay able to find each other by name, also once the one between them
// closed or the frame that opened one is gone. So each keeps the family it was opened in.
const families = new WeakMap<WebContents, object>();

function familyOf(page: WebContents): object {
  const known = families.get(page);
  if (known !== undefined) return known;
  const family = {};
  families.set(page, family);
  return family;
}

/** Counts `page` among those a press can reach, until it is gone. */
export function watchReach(page: WebContents): void {
  const opener = [...open].find((each) => openedBy(page, each));
  if (opener !== undefined) families.set(page, familyOf(opener));
  open.add(page);
  page.once("destroyed", () => open.delete(page));
}

/** The page of each tab that is open. */
export const openPages = (): readonly WebContents[] => [...open];

/** Whether a frame of `opener` opened `page`, and `page` can still reach it. */
function openedBy(page: WebContents, opener: WebContents): boolean {
  const from = page.isDestroyed() ? null : page.opener;
  if (from === null) return false;
  return framesOf(opener).some(({ frameTreeNodeId }) => frameTreeNodeId === from.frameTreeNodeId);
}

/** The site of a frame, also of an empty one, which has that of the page that opened it. */
const siteIn = ({ origin, url }: WebFrameMain): string | undefined => siteOf(origin) ?? siteOf(url);

/** The end of the host of `site`, as "example.com", which every site of one company has. */
const endOf = (site: string): string =>
  (site.split(/[/:]+/)[1] ?? "").split(".").slice(-2).join(".");

/**
 * The sites that `page` and its frames show, each with the company of the page. Two that show one
 * of these can tell each other to send with no window between, and what one leaves there the other
 * finds. Chromium keeps frames apart whose pages are of two companies.
 */
export function sitesOf(page: WebContents): readonly string[] {
  // A frame whose process crashed stays on its page, and runs nothing.
  const frames = framesOf(page).filter((frame) => !frame.isDestroyed());
  const main = frames.find(({ parent }) => parent === null);
  const company = endOf((main && siteIn(main)) ?? "");
  return frames.flatMap((frame) => {
    const site = siteIn(frame);
    return site === undefined ? [] : [`${company} ${site}`];
  });
}

function sharesSite(one: WebContents, other: WebContents): boolean {
  const sites = new Set(sitesOf(other));
  return sitesOf(one).some((site) => sites.has(site));
}

const linked = (one: WebContents, other: WebContents): boolean =>
  familyOf(one) === familyOf(other) ||
  openedBy(one, other) ||
  openedBy(other, one) ||
  sharesSite(one, other);

/**
 * The other pages whose scripts those of `page` can reach: the one that opened it, each one it
 * opened, those opened by one of these, those of its own site, and theirs in turn.
 */
export function reachedFrom(page: WebContents): readonly WebContents[] {
  const reached = new Set([page]);
  // A set gives the pages added while it is read too.
  for (const from of reached)
    for (const each of open) if (!reached.has(each) && linked(from, each)) reached.add(each);
  return [...reached].filter((each) => each !== page);
}

/** `page` and each page its scripts can reach, or undefined when no script of it can be told now. */
export const groupOf = (page: WebContents): readonly WebContents[] | undefined =>
  framesOf(page).length === 0 ? undefined : [page, ...reachedFrom(page)];
