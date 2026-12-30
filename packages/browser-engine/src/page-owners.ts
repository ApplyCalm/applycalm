// Whose page each tab shows (ARCHITECTURE §4.5). The first tab passes from one application to the
// next with the page of the one before still in it, so who has the tab says nothing of the page.
// A page is of the application whose agent opened it, or of the one whose page led there. A turn
// reads no page of another, and a delete closes the pages of its own.
import { tabOwners } from "./tab-owners.ts";

/** Whose a page is, and whether the person took the tab there from the browser bar. */
interface Whose {
  readonly application: number | undefined;
  readonly persons: boolean;
  /** The one the person opened it in, where no turn had the tab, so no turn reads it. */
  readonly openedIn?: number | undefined;
  /** The one it was opened for to look at, as from its site card. The site's own pages after it too. */
  readonly lookedFor?: number | undefined;
}

interface Entry {
  readonly url: string;
  readonly whose: Whose;
}

/** A page ApplyCalm opens, until it shows or comes to nothing. */
interface Opening extends Entry {
  /** Each address of its load once that began: its own, and those the site sent it on to. */
  readonly led: Set<string>;
}

interface Shown {
  whose: Whose;
  /** The tab's history as it was at its last page, and which page of it showed. */
  entries: readonly Entry[];
  active: number;
  opening: Opening | undefined;
  /** What ApplyCalm opened last, until a page shows: a crash can cut that off before it does. */
  last: Entry | undefined;
}

/** A tab's history, which a test plays. */
export interface WithHistory {
  readonly navigationHistory: {
    readonly getAllEntries: () => readonly { readonly url: string }[];
    readonly getActiveIndex: () => number;
  };
}

/** What of a tab's page this reads, which a test plays. */
interface PageOfTab extends WithHistory {
  readonly id: number;
  readonly getURL: () => string;
  readonly isDestroyed: () => boolean;
}

/** What the tab tells of a load that failed: its code, Chromium's name for why, and where. */
export type Failure = [
  event: unknown,
  code: number,
  why: string,
  url: string,
  isMainFrame: boolean,
];

/** What the tab tells of a load that begins, or that the site sends on. */
interface Move {
  readonly url: string;
  readonly isMainFrame: boolean;
  readonly isSameDocument: boolean;
}

interface FollowedPage extends PageOfTab {
  on(event: "did-start-navigation" | "did-redirect-navigation", heard: (to: Move) => void): unknown;
  on(event: "did-navigate", heard: (event: unknown, url: string) => void): unknown;
  on(event: "did-stop-loading" | "will-prevent-unload", heard: () => void): unknown;
  on(
    event: "did-navigate-in-page",
    heard: (event: unknown, url: string, isMainFrame: boolean) => void,
  ): unknown;
  on(event: "did-fail-load", heard: (...failure: Failure) => void): unknown;
}

const NO_ONE: Whose = { application: undefined, persons: false };
const EMPTY = "about:blank";
// Chromium gives -3, ERR_ABORTED, when a load stops with the page before still there.
export const ABORTED = -3;

const tabs = new WeakMap<object, Shown>();

function shownIn(page: object): Shown {
  const known = tabs.get(page);
  if (known !== undefined) return known;
  const made: Shown = {
    whose: NO_ONE,
    entries: [],
    active: -1,
    opening: undefined,
    last: undefined,
  };
  tabs.set(page, made);
  return made;
}

/** The addresses of the tab's history, less the empty pages it began with, which leave it later. */
export function historyOf({ navigationHistory }: WithHistory) {
  const urls = navigationHistory.getAllEntries().map(({ url }) => url);
  const first = urls.findIndex((url) => url !== EMPTY);
  const skipped = first === -1 ? urls.length : first;
  return { urls: urls.slice(skipped), active: navigationHistory.getActiveIndex() - skipped };
}

/** Whose the page is that the tab came to by itself, or by Back or Forward. */
function cameTo(shown: Shown, urls: readonly string[], active: number): Whose {
  const same =
    urls.length === shown.entries.length && urls.every((url, at) => url === shown.entries[at]?.url);
  if (same) return shown.entries[active]?.whose ?? shown.whose;
  // A new page is the last of the history or takes the place of the one before. Any other is one
  // gone back to whose site sent the tab on, and nothing tells whose that is.
  return active === shown.active || active === urls.length - 1 ? shown.whose : NO_ONE;
}

/** Notes the page `page` shows now, with every other page of its history as it was known. */
function note(page: PageOfTab, whose?: Whose): void {
  const shown = shownIn(page);
  const { urls, active } = historyOf(page);
  shown.whose = whose ?? cameTo(shown, urls, active);
  shown.entries = urls.map((url, at) => {
    const before = shown.entries[at];
    if (at === active) return { url, whose: shown.whose };
    return before?.url === url ? before : { url, whose: NO_ONE };
  });
  shown.active = active;
}

/** `url` in full. Chromium writes two signs of a path in another way than Node does. */
const inFull = (url: string): string | undefined =>
  URL.parse(url)?.href.replaceAll("%7C", "|").replaceAll("%5E", "^");

/** Notes from now on whose each page of `page` is. */
export function followPages(page: FollowedPage): void {
  page.on("did-start-navigation", ({ url, isMainFrame, isSameDocument }) => {
    const { opening } = shownIn(page);
    if (opening === undefined || !isMainFrame || isSameDocument) return;
    if (inFull(url) === inFull(opening.url)) opening.led.add(url);
    // The page's own move takes the place of the load on its way.
    else if (opening.led.size > 0) openedNoPage(page);
  });
  page.on("did-redirect-navigation", ({ url, isMainFrame }) => {
    if (isMainFrame) shownIn(page).opening?.led.add(url);
  });
  const came = (url: string) => {
    const shown = shownIn(page);
    // A move the page before had begun can still show once ApplyCalm opens another.
    const opened = shown.opening?.led.has(url) === true ? shown.opening : undefined;
    if (opened !== undefined) shown.opening = undefined;
    shown.last = undefined;
    note(page, opened?.whose);
  };
  page.on("did-navigate", (_event, url) => came(url));
  // Chromium's error page takes the place of the page before.
  page.on("did-fail-load", (...failure) => {
    const [, code, , url, isMainFrame] = failure;
    if (isMainFrame && code !== ABORTED) came(url);
  });
  // The document stays, so the page is still whose it was.
  page.on("did-navigate-in-page", (_event, _url, isMainFrame) => {
    if (isMainFrame) note(page);
  });
  page.on("did-stop-loading", () => openedNoPage(page));
  page.on("will-prevent-unload", () => openedNoPage(page));
}

/**
 * ApplyCalm opens `url` in `page`: the agent for the application that has the tab, or the person
 * from the browser bar, for the one whose turn had it. The address the tab shows already is a
 * reload, whoever asks.
 */
export function opensPage(page: PageOfTab, url: string, by: "agent" | "person"): void {
  if (by === "person" && url === page.getURL()) return;
  const byPerson = by === "person";
  const application = byPerson ? tabOwners.turnOf(page.id) : tabOwners.ownerOf(page.id);
  const openedIn = application === undefined ? tabOwners.ownerOf(page.id) : undefined;
  const shown = shownIn(page);
  // The first page of a tab made to look at one is that page. The person opens any after it.
  const first = shown.whose === NO_ONE && (shown.last === undefined || shown.last.url === url);
  const lookedFor = first ? tabOwners.sourceOf(page.id) : undefined;
  const whose = { application, persons: byPerson, openedIn, lookedFor };
  shown.last = { url, whose };
  shown.opening = { url, whose, led: new Set() };
}

/**
 * The address ApplyCalm opened last in `page` for the person or the agent, while no page showed
 * since. It is never one a page went to by itself, as a form that waits for Send it is.
 */
export const lastOpened = (page: object): string | undefined => shownIn(page).last?.url;

/** What ApplyCalm opened in `page` showed no page. */
export function openedNoPage(page: object): void {
  shownIn(page).opening = undefined;
}

/** An act or a move of the agent's makes the page the person took its own tab to the agent's. */
export function agentWorksOn(page: PageOfTab): void {
  const { whose } = shownIn(page);
  if (whose.persons && whose.application === tabOwners.ownerOf(page.id))
    note(page, { ...whose, persons: false });
}

/**
 * The person hands `application` the tab. A page they opened there is its own to read from now on,
 * and a page of another application is not. The call this gives back makes the page the tab shows
 * then nobody's to read again, for a turn that has to wait after all.
 */
export function handedTo(page: PageOfTab, application: number): () => void {
  const { whose } = shownIn(page);
  if (!whose.persons && whose.application !== undefined) return () => undefined;
  note(page, { ...whose, application });
  return () => {
    if (!page.isDestroyed()) note(page, whose);
  };
}

/** `child`, a tab the page of `opener` opened, starts as that page is. */
export function inheritPage(opener: object, child: object): void {
  shownIn(child).whose = shownIn(opener).whose;
}

/** `page` was emptied, so it shows nobody's page. */
export function pageEmptied(page: object): void {
  tabs.delete(page);
}

/** Whether the page a tab shows is one a turn of `application` may read. */
export const readableFor = (page: object, application: number): boolean =>
  shownIn(page).whose.application === application;

/**
 * Whether the crash of a tab's page ends the work of `application`'s agent there: the page is the
 * application's, or the crash cut off the one ApplyCalm was opening for it. A load that outlives the
 * crash of another application's page still shows its own, so that crash ends nothing.
 */
export function crashStops(page: object, application: number): boolean {
  const { opening, last } = shownIn(page);
  // Chromium tells of the load it stopped before it tells of the crash, so none is opening by then.
  const cutOff = opening === undefined && last?.whose.application === application;
  return cutOff || readableFor(page, application);
}

const userOf = (whose: Whose | undefined) => whose?.application ?? whose?.openedIn;

/**
 * The application whose page a tab shows, or whose opening page its crash cut off, or in which the
 * person opened it. A tab that passed to another application still shows the page of the one before.
 */
export function pageUser(
  page: PageOfTab & { readonly isCrashed: () => boolean },
): number | undefined {
  const { whose, opening, last } = shownIn(page);
  const cutOff = page.isCrashed() && opening === undefined ? userOf(last?.whose) : undefined;
  return cutOff ?? userOf(whose);
}

/**
 * Whether a delete of `application` closes the page a tab shows or opens now: one of its own the
 * person did not take the tab to, one opened for it to look at, or any but another application's at
 * one of `addresses`, its job link and its form, in full. Many jobs can share a host and a path.
 */
export function ownPage(
  page: PageOfTab,
  application: number,
  addresses: readonly string[],
): boolean {
  const shown = shownIn(page);
  // A page that crashed before it first showed left no address of its own.
  const never = shown.entries.length === 0 ? shown.last : undefined;
  const { url, whose } = shown.opening ?? never ?? { url: page.getURL(), whose: shown.whose };
  if (whose.lookedFor !== undefined) return whose.lookedFor === application;
  if (whose.application === application && !whose.persons) return true;
  if (whose.application !== undefined && !whose.persons) return false;
  const full = inFull(url);
  return full !== undefined && addresses.some((one) => inFull(one) === full);
}
