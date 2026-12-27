// The X of a first tab, whose page the person closes while the tab stays (DESIGN.md, the browser pane).
import { stillSending } from "@applycalm/browser-engine/send-watch";
import type { BrowserTab } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { BrowserWindow } from "electron";
import { TabIdSchema } from "../shared/browser.ts";
import { ClosePageSchema, PAGE_CLOSE_CHANNELS } from "../shared/page-close.ts";
import { handle } from "./ipc.ts";
import type { PageClosing } from "./job-page-close.ts";

/** What the close of a page asks of the runs, and tells them. */
export interface ClosesPages extends PageClosing {
  /** The person used the page of `application`, which takes it back from the waiting line. */
  readonly personUses: (application: number) => void;
  /** A page closed, so another application may have room now. */
  readonly pageClosed: () => void;
}

interface Tabs extends ClosesPages {
  /** The tabs on show. */
  readonly now: () => BrowserTab | undefined;
}

export function servePageClose(window: BrowserWindow, tabs: Tabs): void {
  /** The tabs on show, while their first page is the one the person pressed at. */
  const at = (id: number) => {
    const tab = tabs.now();
    return tab !== undefined && !tab.page.isDestroyed() && tab.page.id === id ? tab : undefined;
  };
  handle(window, PAGE_CLOSE_CHANNELS.kept, TabIdSchema, (id) =>
    at(id) === undefined ? null : tabs.keepsPage(id),
  );
  handle(window, PAGE_CLOSE_CHANNELS.close, ClosePageSchema, async ({ tab: id, sure }) => {
    const tab = at(id);
    if (tab === undefined) return "closed";
    const closed = await tabs.closesPage({
      tab: id,
      sure,
      sending: () => stillSending([id]),
      close: async () => {
        const application = tabOwners.ownerOf(id);
        if (application !== undefined) tabs.personUses(application);
        await tab.empty();
      },
    });
    if (closed === "closed") tabs.pageClosed();
    return closed;
  });
}
