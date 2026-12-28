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
  readonly closeOtherSources: (application: number | undefined) => void;
  readonly closeOver: (open: number | undefined, runs: (id: number) => boolean) => void;
}

/** What each set of tabs told last. */
type States<T extends Tab> = ReadonlyMap<T, Pick<TabState, "tabs">>;

export interface LeftBrowser<T extends Tab> {
  readonly window: { readonly isDestroyed: () => boolean };
  readonly tabs: { readonly all: () => readonly T[] };
  readonly states: States<T>;
  /** The application open in the window. */
  readonly open: () => number | undefined;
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

const pagesIn = <T extends Tab>(states: States<T>, tab: T) => states.get(tab)?.tabs ?? [];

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

/** Closes what is over in `tab` of the pages to look at. */
function looks<T extends Tab>({ states, open }: LeftBrowser<T>, tab: T): void {
  const left = leftBy(tab);
  const used = pagesIn(states, tab).some(
    ({ id }) =>
      left !== undefined && tabOwners.keepsAsked(id, left) && (runs(id) || runs(tab.page.id)),
  );
  if (!used) tab.closeOtherSources(open());
}

/**
 * Closes the pages to look at of every application but the open one, and what is over of those that
 * left work: as one just did, the person goes to another page of the app, a phone let a page go or
 * nothing sent there is on its way any more.
 */
export function closeLeft<T extends Tab>(browser: LeftBrowser<T>): void {
  if (browser.window.isDestroyed()) return;
  for (const tab of browser.tabs.all()) {
    looks(browser, tab);
    tab.closeOver(browser.open(), runs);
  }
}

/** Whether the leave `leave` left a page that Undo would bring back. */
const keeps = <T extends Tab>(browser: LeftBrowser<T>, leave: number): boolean =>
  browser.tabs.all().some((tab) =>
    pagesIn(browser.states, tab).some((one) => {
      // A page to look at is bound to no application, so the first one tells of its leave.
      const at = [one.id, tab.page.id].find((id) => tabOwners.leaveOf(id) === leave);
      const left = at === undefined ? undefined : tabOwners.lastOwnerOf(at);
      return left !== undefined && bringsBack(one, left);
    }),
  );

/** Starts the minute of the leave `leave`. */
function starts<T extends Tab>(browser: LeftBrowser<T>, leave: number): void {
  running.add(leave);
  setTimeout(() => {
    running.delete(leave);
    closeLeft(browser);
  }, UNDO_MS);
}

/**
 * Starts the minute of each application as it leaves work, and of each tab opened for one after it.
 * What it gives back is for when the person goes to another page of the app.
 */
export function undoPages<T extends Tab>(
  browser: LeftBrowser<T> & {
    readonly window: { readonly once: (event: "closed", heard: () => void) => unknown };
  },
): () => void {
  const stops = [
    tabOwners.onLeave((leave, opened) => {
      // A tab just opened shows no page yet, and nothing else is over because of it.
      if (opened) return starts(browser, leave);
      if (keeps(browser, leave)) starts(browser, leave);
      closeLeft(browser);
    }),
    onAnswered(() => closeLeft(browser)),
  ];
  browser.window.once("closed", () => stops.forEach((stop) => stop()));
  return () => closeLeft(browser);
}
