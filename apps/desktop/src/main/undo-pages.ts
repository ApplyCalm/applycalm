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
  readonly closeOtherOwn: (
    application: number | undefined,
    stays?: (id: number) => boolean,
  ) => void;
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

/**
 * Whether the minute of the leave that the page `id` of `tab` stands in still runs. One opened there
 * after its application left has the minute of the first page.
 */
function runs({ page }: Tab, id = page.id): boolean {
  const same = tabOwners.lastOwnerOf(id) === tabOwners.lastOwnerOf(page.id);
  const leave = tabOwners.leaveOf(id) ?? (same ? tabOwners.leaveOf(page.id) : undefined);
  return leave !== undefined && running.has(leave);
}

const pagesIn = <T extends Tab>(states: States<T>, tab: T) => states.get(tab)?.tabs ?? [];

/** Whether Undo would bring back `one`, a page of the application `left`, with what is there. */
const bringsBack = (one: TabState["tabs"][number], left: number): boolean =>
  startedIn(one.id) ||
  tabOwners.keepsAsked(one.id, left) ||
  (tabOwners.leftWindow(one.id) && tabOwners.lastOwnerOf(one.id) === left && !isBlank(one));

/** Whether `undoes` can still bring back the application that left `tab`, with pages of its there. */
export function undoing<T extends Tab>(
  states: States<T>,
  undoes: (application: number) => boolean,
  tab: T,
): boolean {
  const left = leftBy(tab);
  if (left === undefined || !undoes(left) || !runs(tab)) return false;
  return pagesIn(states, tab).some((one) => bringsBack(one, left));
}

/** Closes what is over in `tab` of the pages to look at. */
function looks<T extends Tab>({ states, open }: LeftBrowser<T>, tab: T): void {
  const left = leftBy(tab);
  const used = pagesIn(states, tab).some(
    ({ id }) => left !== undefined && tabOwners.keepsAsked(id, left),
  );
  if (!used || !runs(tab)) tab.closeOtherSources(open());
}

/** Closes what is over there of the pages beside the first one that an application left. */
function closesLeft<T extends Tab>({ open }: LeftBrowser<T>, tab: T): void {
  tab.closeOtherOwn(open(), (id) => !tabOwners.leftWindow(id) || runs(tab, id));
}

/**
 * Closes what is over in the tabs of applications that left work, as one just did, a phone let go or
 * a site answered what was sent there.
 */
export function closeLeft<T extends Tab>(browser: LeftBrowser<T>): void {
  if (browser.window.isDestroyed()) return;
  for (const tab of browser.tabs.all()) {
    if (leftBy(tab) !== undefined) looks(browser, tab);
    closesLeft(browser, tab);
  }
}

/** Starts the minute of the leave `leave`, where Undo has a page to bring back. */
function starts<T extends Tab>(browser: LeftBrowser<T>, leave: number): void {
  const kept = browser.tabs.all().some((tab) =>
    pagesIn(browser.states, tab).some((one) => {
      // A page to look at is bound to no application, so the first one tells of its leave.
      const at = [one.id, tab.page.id].find((id) => tabOwners.leaveOf(id) === leave);
      const left = at === undefined ? undefined : tabOwners.lastOwnerOf(at);
      return left !== undefined && bringsBack(one, left);
    }),
  );
  if (!kept) return;
  running.add(leave);
  setTimeout(() => {
    running.delete(leave);
    closeLeft(browser);
  }, UNDO_MS);
}

/**
 * Starts the minute of each application as it leaves work. What it gives back closes the pages to
 * look at of every application but the open one, and what is over of those that left, as the person
 * goes to another page of the app.
 */
export function undoPages<T extends Tab>(
  browser: LeftBrowser<T> & {
    readonly window: { readonly once: (event: "closed", heard: () => void) => unknown };
  },
): () => void {
  const stops = [
    tabOwners.onLeave((leave) => {
      if (!browser.window.isDestroyed()) starts(browser, leave);
      closeLeft(browser);
    }),
    onAnswered(() => closeLeft(browser)),
  ];
  browser.window.once("closed", () => stops.forEach((stop) => stop()));
  return () => {
    for (const tab of browser.tabs.all()) {
      looks(browser, tab);
      closesLeft(browser, tab);
    }
  };
}
