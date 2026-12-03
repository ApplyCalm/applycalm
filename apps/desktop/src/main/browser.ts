// The main process's side of the built-in browser: one tab for the open application.
import { addressToOpen } from "@applycalm/browser-engine/address";
import {
  type BrowserTab,
  openTab,
  type PlaceDownload,
  type TabState,
} from "@applycalm/browser-engine/tab";
import type { BrowserWindow, WebContents } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { AddressTextSchema, type Bounds, PlaceSchema, toWindowPixels } from "../shared/browser.ts";
import { handle } from "./ipc.ts";

/**
 * Answers the page's browser calls, and gives the tab's page to a run. The tab is made when the
 * first page opens, by the person or by a run, and saves its downloads where `downloads` places
 * them.
 */
export function serveBrowser(window: BrowserWindow, downloads: PlaceDownload): () => WebContents {
  let tab: BrowserTab | undefined;
  let bounds: Bounds | undefined;
  let latest: TabState | null = null;
  // The page sends its own pixels. The window's zoom is read each time, as the person may change it.
  const placed = () =>
    bounds === undefined ? undefined : toWindowPixels(bounds, window.webContents.getZoomFactor());
  const send = (state: TabState) => {
    latest = state;
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.tabState, state);
  };
  const made = () => {
    if (tab !== undefined) return tab;
    // Until the app says who drives the tab, no form posts to a new window.
    const opened = openTab(window, { onState: send, downloads, personDrives: () => false });
    opened.place(placed());
    tab = opened;
    return opened;
  };
  handle(window, CHANNELS.openPage, AddressTextSchema, (typed) => {
    const address = addressToOpen(typed);
    if (address === undefined) return false;
    made().open(address);
    return true;
  });
  handle(window, CHANNELS.placeBrowser, PlaceSchema, (place) => {
    bounds = place ?? undefined;
    tab?.place(placed());
  });
  handle(window, CHANNELS.goBack, Schema.Undefined, () => tab?.back());
  handle(window, CHANNELS.goForward, Schema.Undefined, () => tab?.forward());
  handle(window, CHANNELS.reload, Schema.Undefined, () => tab?.reload());
  handle(window, CHANNELS.getTabState, Schema.Undefined, () => latest);
  return () => made().page;
}
