// The pages a person opened and used in an application that left work, as by an archive. Undo brings
// the application back with what they typed, so such a page outlives a change of the app's page.
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { TabState } from "../shared/browser.ts";

/** Longer than any Undo is offered (renderer/frame/undo.ts), also after several in a row. */
export const UNDO_MS = 60_000;

interface Tab {
  readonly page: { readonly id: number };
  readonly closeOtherSources: (application: number | undefined) => void;
}

interface Browser<T extends Tab> {
  readonly window: { readonly isDestroyed: () => boolean };
  readonly tabs: { readonly all: () => readonly T[] };
  /** What each set of tabs told last. */
  readonly states: ReadonlyMap<T, Pick<TabState, "tabs">>;
  /** The application open in the window. */
  readonly open: () => number | undefined;
}

/** Whether an application that left work left a page there that the person used. */
function keepsLeft({ page }: Tab, { tabs }: Pick<TabState, "tabs"> = { tabs: [] }): boolean {
  if (tabOwners.ownerOf(page.id) !== undefined) return false;
  const last = tabOwners.lastOwnerOf(page.id);
  return last !== undefined && tabs.some(({ id }) => tabOwners.keepsAsked(id, last));
}

// The sets of tabs whose pages close once their minute is over.
const waits = new WeakSet<Tab>();

/**
 * Closes the pages to look at of every application but the open one, as the person went to another
 * page of the app. Those an application left with their work in them go a minute later.
 */
export function closeLooked<T extends Tab>({ window, tabs, states, open }: Browser<T>): void {
  const later = (tab: T) => {
    if (waits.has(tab)) return;
    waits.add(tab);
    setTimeout(() => {
      waits.delete(tab);
      if (!window.isDestroyed() && tabs.all().includes(tab)) tab.closeOtherSources(open());
    }, UNDO_MS);
  };
  for (const tab of tabs.all()) {
    if (keepsLeft(tab, states.get(tab))) later(tab);
    else tab.closeOtherSources(open());
  }
}
