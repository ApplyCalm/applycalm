// The X of a browser tab: what keeps its page open, the question before a started form goes, and the
// close itself (DESIGN.md, the browser pane).
import { startedOn, visitOf } from "@applycalm/browser-engine/page-started";
import { onAnswered, stillSending } from "@applycalm/browser-engine/send-watch";
import type { BrowserTab } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { type BrowserWindow, webContents } from "electron";
import { Schema } from "effect";
import { ClosePageSchema, PAGE_CLOSE_CHANNELS } from "../shared/page-close.ts";
import { handle } from "./ipc.ts";
import type { OpenPage, PageClosing } from "./job-page-close.ts";
import type { States } from "./tabs-told.ts";

/** What the close of a page asks of the runs, and tells them. */
export interface ClosesPages extends Pick<PageClosing, "keepsPage" | "closesPage" | "pageLetGo"> {
  /** The person used the page of `application`, which takes it back from the waiting line. */
  readonly personUses: (application: number) => void;
}

interface Tabs extends ClosesPages {
  /** The tabs on show. */
  readonly now: () => BrowserTab | undefined;
  readonly states: States;
}

/** The page `id` of the tabs `tab`, for its close, or nothing once it is gone. */
export function openPage(
  { states, personUses }: Pick<Tabs, "states" | "personUses">,
  tab: BrowserTab,
  id: number,
): OpenPage | undefined {
  const page = webContents.fromId(id);
  if (page === undefined) return undefined;
  return {
    visit: () => visitOf(page),
    started: () => startedOn(page),
    sending: () => stillSending([id]),
    used: () => {
      const application = tabOwners.ownerOf(id);
      if (application !== undefined) personUses(application);
    },
    close: async (over) => {
      await tab.close(id, over);
      return tab.page.id === id && states.get(tab)?.emptied === true;
    },
  };
}

export function servePageClose(window: BrowserWindow, tabs: Tabs): void {
  const { states } = tabs;
  const shown = () => {
    const tab = tabs.now();
    return tab === undefined ? [] : (states.get(tab)?.tabs ?? []);
  };
  /** The page of the tab `id`, while the pane shows that tab among its own. */
  const pageIn = (id: number): OpenPage | undefined => {
    const tab = tabs.now();
    return tab === undefined || !shown().some((one) => one.id === id)
      ? undefined
      : openPage(tabs, tab, id);
  };
  handle(window, PAGE_CLOSE_CHANNELS.kept, Schema.Undefined, () =>
    shown().flatMap(({ id }) => {
      const why = tabs.keepsPage(id, { sending: () => stillSending([id]) });
      return why === null ? [] : [{ tab: id, why }];
    }),
  );
  handle(window, PAGE_CLOSE_CHANNELS.close, ClosePageSchema, async (close) => {
    const page = pageIn(close.tab);
    return page === undefined ? "closed" : tabs.closesPage(close, page);
  });
  const stop = onAnswered(() => {
    if (!window.isDestroyed()) window.webContents.send(PAGE_CLOSE_CHANNELS.answered);
  });
  window.once("closed", stop);
}
