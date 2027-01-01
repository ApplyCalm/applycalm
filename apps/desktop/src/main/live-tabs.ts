// The browser's side of the live tab on a phone (phone-live.ts): the tabs of every application, also
// of one the pane does not show now.
import type { BrowserTab, TabState } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { type BrowserWindow, webContents } from "electron";
import type { KeptTabs } from "./kept-tabs.ts";
import type { LiveApp } from "./phone-live.ts";
import { withPages } from "./tabs-told.ts";
import { closeLeft, type FreeingBrowser, frees } from "./undo-pages.ts";

/** What a phone's live tab asks of the browser. */
export type LiveTabs = Pick<LiveApp, "tabs" | "pageOf" | "show" | "move" | "sizeFor" | "points">;

interface Browser extends FreeingBrowser<BrowserTab> {
  readonly window: Pick<BrowserWindow, "isDestroyed" | "once">;
  readonly tabs: Pick<KeptTabs<BrowserTab>, "onShow" | "all" | "tidy">;
  /** What each set of tabs told last. */
  readonly states: ReadonlyMap<BrowserTab, TabState>;
  /** Whether the person points at a field on the computer. */
  readonly points: () => boolean;
  /** Makes a move of the person's in the tabs `tab`. */
  readonly byPerson: (
    move: () => void | Promise<void>,
    how: { readonly named?: "reload"; readonly tab: BrowserTab },
  ) => Promise<void>;
  /** Hears each change of whose the tabs are. */
  readonly turned: () => void;
}

export function tabsForPhone(browser: Browser): LiveTabs {
  const { window, tabs, states, points, byPerson, turned } = browser;
  window.once("closed", tabOwners.onBind(turned));
  /** The tabs that hold the page `id`, also once they are another application's. */
  const holding = (id: number) => {
    for (const [tab, state] of states) {
      const at = state.tabs.findIndex((one) => one.id === id);
      if (at >= 0) return { tab, at };
    }
    return undefined;
  };
  return {
    points,
    // Tabs that passed to an application show the page of the one before until it opens its own.
    tabs: () =>
      window.isDestroyed()
        ? []
        : [...states].flatMap(([tab, state]) => {
            const application = tab.page.isDestroyed() ? undefined : tabOwners.ownerOf(tab.page.id);
            if (application === undefined || tabs.onShow(application) !== tab) return [];
            const seen = withPages(state);
            return seen.tabs.length === 0 ? [] : [{ application, state: seen }];
          }),
    pageOf: (id) => {
      const page = webContents.fromId(id);
      return page?.isDestroyed() === true ? undefined : page;
    },
    show: (id) => {
      const found = holding(id);
      found?.tab.show(found.at);
    },
    move: async (id, how) => {
      const tab = holding(id)?.tab;
      if (tab !== undefined)
        await byPerson(() => tab[how](), how === "reload" ? { named: how, tab } : { tab });
    },
    // Control ends as the window closes too, and its tabs then have no size to take back.
    sizeFor: (id, phone) => {
      if (window.isDestroyed()) return;
      holding(id)?.tab.sizeFor(id, phone);
      // A page stays while a phone holds it, also once its time is over.
      if (phone === undefined) frees(browser);
      else closeLeft(browser);
    },
  };
}
