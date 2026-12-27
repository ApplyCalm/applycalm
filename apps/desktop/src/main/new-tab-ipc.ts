// The plus after the browser's tabs: an empty tab of the person's own, which the agent never works in
// (DESIGN.md, the browser pane).
import type { BrowserTab } from "@applycalm/browser-engine/tab";
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { handle } from "./ipc.ts";
import { CLOSE_LIMIT_MS } from "./job-page-close.ts";
import { tabsForNew } from "./new-tab.ts";

type Tabs = Omit<Parameters<typeof tabsForNew<BrowserTab>>[0], "empties">;

const empties = (tab: BrowserTab) => tab.close(tab.page.id, AbortSignal.timeout(CLOSE_LIMIT_MS));

export function serveNewTab(window: BrowserWindow, tabs: Tabs): void {
  handle(window, CHANNELS.newTab, Schema.Undefined, async () => {
    const tab = await tabsForNew({ ...tabs, empties });
    if (tab === undefined) throw new Error("The pane does not show the application's tabs yet.");
    return tab.openNew();
  });
}
