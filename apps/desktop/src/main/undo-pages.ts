// What a person did on the pages of an application that left work, and what they opened beside them.
// Undo of an archive brings it back, so those pages outlive a change of the app's page, for a minute
// from the moment they left.
import { startedIn } from "@applycalm/browser-engine/page-started";
import { onAnswered } from "@applycalm/browser-engine/send-watch";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { TabState } from "../shared/browser.ts";
import { isBlank } from "./tabs-told.ts";

/**
 * Longer than the Undo of one archive is offered (renderer/frame/undo.ts). Archives less than five
 * seconds apart share one Undo that each prolongs. In a row that goes on for longer than a minute,
 * it still brings the first ones back, but not what this file closed by then.
 */
export const UNDO_MS = 60_000;

interface Tab {
  readonly page: { readonly id: number };
  readonly closeOtherSources: (
    application: number | undefined,
    stays?: (id: number) => boolean,
  ) => void;
  readonly closeOver: (open: number | undefined, runs: (id: number) => boolean) => void;
}

/** What each set of tabs told last. */
type States<T extends Tab> = ReadonlyMap<T, Pick<TabState, "tabs">>;

export interface LeftBrowser<T extends Tab> {
  readonly window: { readonly isDestroyed: () => boolean };
  readonly tabs: {
    readonly all: () => readonly T[];
    /** Closes the sets that wait for nobody, but the one that `shows` and a few. */
    readonly tidy: (shows?: T) => void;
  };
  readonly states: States<T>;
  /** The application open in the window. */
  readonly open: () => number | undefined;
  /** The one the person is at, also while another page of the app is open (open-now.ts). */
  readonly at: () => number | undefined;
  /** The set on show. */
  readonly now: () => T | undefined;
}

/** The leaves whose minute still runs, each by its number. */
const running = new Set<number>();

/** The application that left `tab` as it left work, while no other one has it. */
const leftBy = ({ page }: Tab): number | undefined =>
  tabOwners.ownerOf(page.id) === undefined ? tabOwners.lastOwnerOf(page.id) : undefined;

/** Whether the minute of the leave that the tab `id` stands in still runs. */
function runs(id: number): boolean {
  const leave = tabOwners.leaveOf(id);
  return leave !== undefined && running.has(leave);
}

/** Whether the minute of the application that left `tab` still runs, whatever it left there. */
export const leftNow = (tab: Tab): boolean => leftBy(tab) !== undefined && runs(tab.page.id);

/** Whether the tab `id` is one the person opened in `application` and typed something in. */
const typedFor = (id: number, application: number | undefined): boolean =>
  application !== undefined &&
  tabOwners.isOwn(id) &&
  startedIn(id) &&
  tabOwners.lastOwnerOf(id) === application;

const pagesIn = <T extends Tab>(states: States<T>, tab: T) => states.get(tab)?.tabs ?? [];

interface Asked {
  /** The application the person is at. */
  readonly at: number | undefined;
  /** The one whose turn asks for the tabs, if one does. */
  readonly by?: number | undefined;
}

/**
 * Whether `tab` waits for the application that left it: its minute runs, or the person is at it and
 * typed something in a tab of their own there, in front or not. A turn of that one may have it.
 */
export function heldFor<T extends Tab>(states: States<T>, { at, by }: Asked, tab: T): boolean {
  if (by !== undefined && leftBy(tab) === by) return false;
  return leftNow(tab) || pagesIn(states, tab).some(({ id }) => typedFor(id, at));
}

/** Whether Undo would bring back `one`, a page of the application `left`, with what is there. */
const bringsBack = (one: TabState["tabs"][number], left: number): boolean =>
  startedIn(one.id) ||
  tabOwners.keepsAsked(one.id, left) ||
  (tabOwners.isBeside(one.id) && tabOwners.lastOwnerOf(one.id) === left && !isBlank(one));

/** Whether `undoes` can still bring back the application that left `tab`, with pages of its there. */
export function undoing<T extends Tab>(
  states: States<T>,
  undoes: (application: number) => boolean,
  tab: T,
): boolean {
  const left = leftBy(tab);
  if (left === undefined || !undoes(left)) return false;
  return pagesIn(states, tab).some(
    (one) => bringsBack(one, left) && (runs(one.id) || runs(tab.page.id)),
  );
}

/** Closes what is over in `tab` of the pages to look at, but one that `stays`. */
function looks<T extends Tab>(
  { states, open }: LeftBrowser<T>,
  tab: T,
  stays?: (id: number) => boolean,
): void {
  const left = leftBy(tab);
  const used = pagesIn(states, tab).some(
    ({ id }) =>
      left !== undefined && tabOwners.keepsAsked(id, left) && (runs(id) || runs(tab.page.id)),
  );
  if (!used) tab.closeOtherSources(open(), stays);
}

/** Whether `id` is a page to look at of the application at work that has `tab`. */
const isTheirs =
  ({ page }: Tab) =>
  (id: number): boolean => {
    const owner = tabOwners.ownerOf(page.id);
    return owner !== undefined && tabOwners.sourceOf(id) === owner;
  };

/**
 * Closes what is over of the applications that left work, as one just did, a minute ended, a phone
 * let a page go or nothing sent there is on its way any more. An application at work keeps the pages
 * to look at in its own tabs until the person goes elsewhere. A tab of their own with something typed
 * in it stays until they go to another application.
 */
export function closeLeft<T extends Tab>(browser: LeftBrowser<T>): void {
  if (browser.window.isDestroyed()) return;
  // What a close leads to can close others of them.
  const stays = (id: number) => runs(id) || typedFor(id, browser.at());
  for (const tab of browser.tabs.all().slice()) {
    looks(browser, tab, isTheirs(tab));
    tab.closeOver(browser.open(), stays);
  }
  browser.tabs.tidy(browser.now());
}

export interface FreeingBrowser<T extends Tab> extends LeftBrowser<T> {
  /** Hears that tabs may be free for another application, here also where no page closed. */
  readonly pageClosed: () => void;
}

interface Leaving<T extends Tab> extends FreeingBrowser<T> {
  readonly window: {
    readonly isDestroyed: () => boolean;
    readonly once: (event: "closed", heard: () => void) => unknown;
  };
}

/** Closes what is over, as no one waits any more for what stayed in some tabs. */
export function frees<T extends Tab>(browser: FreeingBrowser<T>): void {
  closeLeft(browser);
  if (!browser.window.isDestroyed()) browser.pageClosed();
}

/** Starts the minute of the leave `leave`, which `lasts` so many milliseconds. */
function starts<T extends Tab>(browser: Leaving<T>, leave: number, lasts: number): void {
  running.add(leave);
  setTimeout(() => {
    running.delete(leave);
    frees(browser);
  }, lasts);
}

/**
 * Starts the minute of each application as it leaves work, and of each tab opened for one after it.
 * What it gives back closes what is over as the person goes to another page of the app, with the
 * pages to look at of every application but the open one.
 */
export function undoPages<T extends Tab>(browser: Leaving<T>, lasts = UNDO_MS): () => void {
  const stops = [
    tabOwners.onLeave((leave, opened) => {
      starts(browser, leave, lasts);
      // A tab just opened shows no page yet, and nothing else is over because of it.
      if (!opened) closeLeft(browser);
    }),
    onAnswered(() => frees(browser)),
  ];
  browser.window.once("closed", () => stops.forEach((stop) => stop()));
  return () => {
    for (const tab of browser.tabs.all()) looks(browser, tab);
    closeLeft(browser);
  };
}
