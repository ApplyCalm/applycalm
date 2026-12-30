// Which tabs' scripts can run or tell each other's, so a press in one can make another send its form
// (ARCHITECTURE §4.4, layer 3). A change here is the owner's to read line by line (rule 28).
import type { WebContents, WebFrameMain } from "electron";
import type { Acted } from "./act-marks.ts";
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

const domainAt = (site: string | undefined): string | undefined =>
  site?.split(/[/:]+/)[1]?.split(".").slice(-2).join(".");

// The frames of each page the agent acted in, by the id each keeps wherever it goes, so what the
// agent did in one goes on with it to the domain it moves to.
const actedIn = new WeakMap<WebContents, Set<number>>();

// The agent never acts in a CAPTCHA, and employers' pages of all kinds hold one. Its host ends as
// that of other sites, such as a form or a search of Google's, which would tie all those pages.
const CAPTCHA =
  /^https:\/\/(?:(?:www|recaptcha)\.google\.com\/recaptcha|challenges\.cloudflare\.com)\//;
export const isCaptcha = (address: string): boolean => CAPTCHA.test(address);

/** Whether `frame` is a CAPTCHA's, or one that a CAPTCHA made inside its own. */
const inCaptcha = ({ url, parent }: WebFrameMain): boolean =>
  isCaptcha(url) || (parent !== null && inCaptcha(parent));

/**
 * The agent acts in the frames of `page` at `addresses`, one inside the other. Gives their domains.
 * Playwright and Electron can tell two addresses of one frame, so each frame of such a site counts.
 */
export function noteFrames(page: WebContents, addresses: readonly string[]): readonly string[] {
  const noted = actedIn.get(page) ?? new Set();
  // The page itself can move the focus into its CAPTCHA.
  const sites = new Set(addresses.filter((each) => !isCaptcha(each)).map(siteOf));
  for (const { url, frameTreeNodeId } of framesOf(page))
    if (sites.has(siteOf(url))) noted.add(frameTreeNodeId);
  actedIn.set(page, noted);
  return [...sites].map(domainAt).filter((each) => each !== undefined);
}

/**
 * The end of the host `page` shows, as "example.com", which every site of one company has. Two pages
 * with the same one can tell each other to send with no window between, as by a cookie, and what one
 * leaves there the other finds. With `acted`, those of its frames where the agent acted in one count
 * too, as two employers' pages can hold one application system each. Any other frame ties nothing.
 */
export function domainsOf(page: WebContents, acted?: Acted): readonly string[] {
  const [main, ...inside] = framesOf(page);
  const own = main && domainAt(siteIn(main));
  const noted = actedIn.get(page);
  const framed = (acted === undefined ? [] : inside).flatMap((frame) => {
    const domain = inCaptcha(frame) ? undefined : domainAt(siteIn(frame));
    if (domain === undefined) return [];
    return noted?.has(frame.frameTreeNodeId) || acted?.(domain) ? [domain] : [];
  });
  return [...new Set(own === undefined ? framed : [own, ...framed])];
}

/** Every open page that shows `domain`, itself or in any frame but a CAPTCHA's. */
export const holding = (domain: string): readonly WebContents[] =>
  [...open].filter((each) => domainsOf(each, () => true).includes(domain));

function sharesDomain(one: WebContents, other: WebContents, acted?: Acted): boolean {
  const theirs = domainsOf(other, acted);
  return domainsOf(one, acted).some((domain) => theirs.includes(domain));
}

const linked = (one: WebContents, other: WebContents, acted?: Acted): boolean =>
  familyOf(one) === familyOf(other) ||
  openedBy(one, other) ||
  openedBy(other, one) ||
  sharesDomain(one, other, acted);

/**
 * The other pages whose scripts those of `page` can reach: the one that opened it, each one it
 * opened, those opened by one of these, those of a domain it shows as `domainsOf` tells, and theirs
 * in turn.
 */
export function reachedFrom(page: WebContents, acted?: Acted): readonly WebContents[] {
  const reached = new Set([page]);
  // A set gives the pages added while it is read too.
  for (const from of reached)
    for (const each of open) if (!reached.has(each) && linked(from, each, acted)) reached.add(each);
  return [...reached].filter((each) => each !== page);
}

/** `page` and each page its scripts can reach, or undefined when no script of it can be told now. */
export const groupOf = (page: WebContents, acted?: Acted): readonly WebContents[] | undefined =>
  framesOf(page).length === 0 ? undefined : [page, ...reachedFrom(page, acted)];
