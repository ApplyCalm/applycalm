// What the sets of tabs tell of their pages, and whether the person still needs one they opened
// there to look at (ARCHITECTURE §4.1).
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
  /** Hears that a page beside the first one of a set closed. */
  readonly pageClosed: () => void;
}

/** Keeps in `states` what tabs tell until they close, which `passes` on, a close with nothing. */
export function tabTells<T extends Told, P = WebContents>(
  states: States<T>,
  { turned, pageClosed }: Hearing,
  passes: (tab: T, on?: On<P>) => void,
) {
  const told: Tells<T, P> = (tab, on) => {
    const before = states.get(tab)?.tabs.length ?? 0;
    states.set(tab, on.state);
    passes(tab, on);
    turned();
    if (on.state.tabs.length < before) pageClosed();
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
 * `state` without a first tab whose page the person closed, which has nothing to look at. None is
 * on show then, unless the person looks at another tab.
 */
export function withPages(state: TabState): TabState {
  if (state.emptied !== true) return state;
  return { ...state, tabs: state.tabs.slice(1), shown: state.shown - 1 };
}
