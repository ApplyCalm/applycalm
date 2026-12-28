// What a person did on the pages of an application that left work. Undo of an archive brings it back,
// so such a page outlives a change of the app's page, for a minute from the moment it left.
import { startedIn } from "@applycalm/browser-engine/page-started";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { TabState } from "../shared/browser.ts";

/** Longer than any Undo is offered (renderer/frame/undo.ts), also after several in a row. */
export const UNDO_MS = 60_000;

interface Tab {
  readonly page: { readonly id: number };
  readonly closeOtherSources: (application: number | undefined) => void;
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

/** The minute of the last leave of a set of tabs, which that leave alone has. */
interface Minute {
  readonly leave: number;
  over: boolean;
}

const minutes = new WeakMap<Tab, Minute>();

/** Whether the minute of the leave that `tab` stands in is still running. */
function runs(tab: Tab): boolean {
  const leave = tabOwners.leaveOf(tab.page.id);
  const minute = minutes.get(tab);
  return leave !== undefined && (minute?.leave !== leave || !minute.over);
}

/** The application that left `tab` as it left work, while no other one has it. */
const leftBy = ({ page }: Tab): number | undefined =>
  tabOwners.ownerOf(page.id) === undefined ? tabOwners.lastOwnerOf(page.id) : undefined;

const idsIn = <T extends Tab>(states: States<T>, tab: T) =>
  (states.get(tab)?.tabs ?? []).map(({ id }) => id);

/** Whether `undoes` can still bring back the application that left `tab`, with work of its there. */
export function undoing<T extends Tab>(
  states: States<T>,
  undoes: (application: number) => boolean,
  tab: T,
): boolean {
  const left = leftBy(tab);
  if (left === undefined || !undoes(left) || !runs(tab)) return false;
  return idsIn(states, tab).some((id) => startedIn(id) || tabOwners.keepsAsked(id, left));
}

/** Starts the minute of the leave `tab` stands in, once. Undo, or another leave, ends it. */
function starts<T extends Tab>({ window, tabs, open }: LeftBrowser<T>, tab: T): void {
  const leave = tabOwners.leaveOf(tab.page.id);
  if (leave === undefined || minutes.get(tab)?.leave === leave) return;
  const minute: Minute = { leave, over: false };
  minutes.set(tab, minute);
  setTimeout(() => {
    minute.over = true;
    if (window.isDestroyed() || !tabs.all().includes(tab)) return;
    if (minutes.get(tab) === minute && leftBy(tab) !== undefined) tab.closeOtherSources(open());
  }, UNDO_MS);
}

function looks<T extends Tab>(browser: LeftBrowser<T>, tab: T): void {
  starts(browser, tab);
  const left = leftBy(tab);
  const used = idsIn(browser.states, tab).some(
    (id) => left !== undefined && tabOwners.keepsAsked(id, left),
  );
  if (!used || !runs(tab)) tab.closeOtherSources(browser.open());
}

/** Closes what is over in the tabs of applications that left work, as one just did or a phone let go. */
export function closeLeft<T extends Tab>(browser: LeftBrowser<T>): void {
  if (browser.window.isDestroyed()) return;
  for (const tab of browser.tabs.all()) if (leftBy(tab) !== undefined) looks(browser, tab);
}

/**
 * Starts the minute of each application as it leaves work. What it gives back closes the pages to
 * look at of every application but the open one, as the person goes to another page of the app.
 */
export function undoPages<T extends Tab>(
  browser: LeftBrowser<T> & {
    readonly window: { readonly once: (event: "closed", heard: () => void) => unknown };
  },
): () => void {
  browser.window.once(
    "closed",
    tabOwners.onLeave(() => closeLeft(browser)),
  );
  return () => {
    for (const tab of browser.tabs.all()) looks(browser, tab);
  };
}
