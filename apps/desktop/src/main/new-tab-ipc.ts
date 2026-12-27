// The plus after the browser's tabs: an empty tab of the person's own, which the agent never works in
// (DESIGN.md, the browser pane).
import type { BrowserTab } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { handle } from "./ipc.ts";
import { CLOSE_LIMIT_MS } from "./job-page-close.ts";
import type { OneAtATime } from "./one-at-a-time.ts";

/** What the plus asks of the turns. */
export interface NewTabOptions {
  /** Whether a turn of the application works, or was asked for and waits. */
  readonly goesOn: (application: number) => boolean;
  /** Runs a step while no turn starts. */
  readonly betweenTurns: OneAtATime["inTurn"];
}

interface Tabs extends NewTabOptions {
  readonly persons: () => BrowserTab;
  readonly now: () => BrowserTab | undefined;
  readonly open: () => number | undefined;
  readonly follow: () => void;
}

export function serveNewTab(
  window: BrowserWindow,
  { persons, now, open, follow, goesOn, betweenTurns }: Tabs,
): void {
  /**
   * Puts `tab`, whose first page is still that of the application that had it before, on show with
   * that page gone. A turn about to open its own page there does so first.
   */
  const clears = (tab: BrowserTab) =>
    betweenTurns(async () => {
      const application = open();
      if (tab === now() || (application !== undefined && goesOn(application))) return;
      await tab.close(tab.page.id, AbortSignal.timeout(CLOSE_LIMIT_MS));
      tabOwners.emptied(tab.page.id);
      follow();
    });
  handle(window, CHANNELS.newTab, Schema.Undefined, async () => {
    const tab = persons();
    if (tab !== now()) await clears(tab);
    if (tab !== now()) throw new Error("The pane does not show the application's tabs yet.");
    return tab.openNew();
  });
}
