// What the sets of tabs tell of their pages, and whether the person still needs one they opened
// there to look at (ARCHITECTURE §4.1).
import { startedIn } from "@applycalm/browser-engine/page-started";
import type { BrowserTab, TabState } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { WebContents } from "electron";

interface Told {
  readonly page: { readonly id: number };
  readonly discard: () => void;
}

/** What each set of tabs told last. */
export type States<T extends Told = BrowserTab> = Map<T, TabState>;

/** What a set tells: its state, and the page on show there. */
interface On<P> {
  readonly state: TabState;
  readonly page: P;
}

export type Tells<T extends Told = BrowserTab, P = WebContents> = (tab: T, on: On<P>) => void;

interface Hearing {
  /** Hears each change of any tabs. */
  readonly turned: () => void;
  /**
   * Hears that a page closed or made way for another, so a form there holds its tab no more, and of
   * the application a close left with no page, if it did.
   */
  readonly pageClosed: (left?: number) => void;
}

/**
 * Whether `one` is a tab the person opened that has no page yet, nor one on its way, nor one that did
 * not open, which they can ask for again.
 */
export const isBlank = ({ id, address, loading, failed }: TabState["tabs"][number]): boolean =>
  address === "" && loading !== true && failed !== true && tabOwners.isOwn(id);

/** Whether `tab` holds pages, besides its first one and empty tabs the person opened. */
export const holdsMore = <T extends Told>(states: States<T>, tab: T): boolean =>
  (states.get(tab)?.tabs ?? []).filter((one) => !isBlank(one)).length > 1;

/**
 * Whether the person has a page in a tab they opened in `tab`, one on its way too. That of an
 * application that left work waits for nobody.
 */
export function ownPages<T extends Told>(states: States<T>, tab: T): boolean {
  const { id } = tab.page;
  if (tabOwners.ownerOf(id) === undefined && tabOwners.lastOwnerOf(id) !== undefined) return false;
  return (states.get(tab)?.tabs ?? []).some((one) => tabOwners.isOwn(one.id) && !isBlank(one));
}

/**
 * Counts, from now on, the pages that hold a form the person or the agent began, whoever is at work
 * there, so a quit loses it. The page an application left work with, as one that was sent, counts no
 * more. One the person opened there since does.
 */
export function formsBegun<T extends Told>(states: States<T>): () => number {
  const pages = () => [...states.values()].flatMap(({ tabs }) => tabs);
  /** Which page each tab showed as its application left. */
  const left = new Map<number, number>();
  tabOwners.onLeave((leave) => {
    for (const { id, visit } of pages()) if (tabOwners.leaveOf(id) === leave) left.set(id, visit);
  });
  return () =>
    pages().filter(
      ({ id, visit }) =>
        startedIn(id) && (tabOwners.ownerOf(id) !== undefined || left.get(id) !== visit),
    ).length;
}

/** Whether the tab on show in `tab` is one the person opened, where the agent never works. */
export function ownOnShow<T extends Told>(states: States<T>, tab: T): boolean {
  const { tabs = [], shown = 0 } = states.get(tab) ?? {};
  const one = tabs[shown];
  return one !== undefined && tabOwners.isOwn(one.id);
}

/**
 * The application of `tab` once the person closed its page there and no other tab holds one of its
 * pages, in which they may have typed.
 */
export function leftEmpty<T extends Told>(states: States<T>, tab: T): number | undefined {
  const { id } = tab.page;
  const application = states.get(tab)?.emptied ? tabOwners.ownerOf(id) : undefined;
  const all = [...states.values()].flatMap(({ tabs }) => tabs);
  const others = all.some(
    (one) => one.id !== id && tabOwners.ownerOf(one.id) === application && !isBlank(one),
  );
  return others ? undefined : application;
}

/** Keeps in `states` what tabs tell until they close, which `passes` on, a close with nothing. */
export function tabTells<T extends Told, P = WebContents>(
  states: States<T>,
  { turned, pageClosed }: Hearing,
  passes: (tab: T, on?: On<P>) => void,
) {
  const told: Tells<T, P> = (tab, on) => {
    const { tabs = [], emptied } = states.get(tab) ?? {};
    states.set(tab, on.state);
    passes(tab, on);
    turned();
    const now = new Map(on.state.tabs.map(({ id, visit }) => [id, visit]));
    const gone = tabs.some(({ id, visit }) => now.get(id) !== visit);
    if (gone || (on.state.emptied && !emptied)) pageClosed(leftEmpty(states, tab));
  };
  const close = (tab: T) => {
    states.delete(tab);
    passes(tab);
    tab.discard();
    turned();
  };
  return { told, close };
}

/** Whether the page on show in `tab` is one the person opened to look at. */
export function looksAt<T extends Told>(states: States<T>, tab: T): boolean {
  const { tabs = [], shown = 0 } = states.get(tab) ?? {};
  const page = tabs[shown];
  return page !== undefined && tabOwners.sourceOf(page.id) !== undefined;
}

/**
 * Whether they still look there, or used the page of its application's site card, on show or not,
 * as they may have typed in it. The application's leaving work ends both.
 */
export const looksIn =
  <T extends Told>(states: States<T>) =>
  (tab: T): boolean => {
    const owner = tabOwners.ownerOf(tab.page.id);
    if (owner === undefined) return false;
    const pages = states.get(tab)?.tabs ?? [];
    return looksAt(states, tab) || pages.some(({ id }) => tabOwners.keepsAsked(id, owner));
  };

/**
 * `state` without the tabs that have nothing to look at, as a first one whose page the person closed,
 * or one they opened that has no page yet. None is on show while the person is at such a tab.
 */
export function withPages(state: TabState): TabState {
  const { shown: on, loading, failed, crashed } = state;
  // A first page on its way, or one that failed, has no address yet.
  const comes = loading || failed !== undefined || crashed === true;
  const tabs = state.tabs.filter(
    ({ address }, at) =>
      !(at === 0 && state.emptied === true) && (address !== "" || (at === on && comes)),
  );
  if (tabs.length === state.tabs.length) return state;
  const shown = state.tabs[on];
  return { ...state, tabs, shown: shown === undefined ? -1 : tabs.indexOf(shown) };
}
