// The main process's side of the built-in browser: one tab for the open application.
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { FormWatch } from "@applycalm/browser-engine/held";
import {
  type BrowserTab,
  openTab,
  type PlaceDownload,
  type TabState,
} from "@applycalm/browser-engine/tab";
import type { BrowserWindow, WebContents } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import {
  AddressTextSchema,
  type Bounds,
  LookSchema,
  PlaceSchema,
  TabIndexSchema,
  toWindowPixels,
} from "../shared/browser.ts";
import { handle } from "./ipc.ts";

export interface BrowserOptions {
  /** Where each file a page of the tabs downloads is saved. */
  readonly downloads: PlaceDownload;
  /** Whether no turn of the agent's is at work, or the person took the tab, so a form may post. */
  readonly personDrives: () => boolean;
  /**
   * The person moved the first tab from the browser bar, so it is theirs as this is called, and
   * this answers once the turn that drove it has ended (ARCHITECTURE §4.3).
   */
  readonly personMoves: () => Promise<void>;
  readonly forms: FormWatch;
}

export interface ServedBrowser {
  readonly tab: () => WebContents;
  /** The shown tab's latest state, or null before any page opened. */
  readonly currentTab: () => TabState | null;
}

/**
 * Answers the page's browser calls, and gives the first tab's page to a run. The tabs are made
 * when the first page opens, by the person or by a run.
 */
export function serveBrowser(window: BrowserWindow, options: BrowserOptions): ServedBrowser {
  let tab: BrowserTab | undefined;
  let bounds: Bounds | undefined;
  let latest: TabState | null = null;
  // How often the tab on show or its address changed, by every report of the tabs.
  let moves = 0;
  // The page sends its own pixels. The window's zoom is read each time, as the person may change it.
  const placed = () =>
    bounds === undefined ? undefined : toWindowPixels(bounds, window.webContents.getZoomFactor());
  const send = (state: TabState) => {
    if (latest?.shown !== state.shown || latest.address !== state.address) moves += 1;
    latest = state;
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.tabState, state);
  };
  const made = () => {
    if (tab !== undefined) return tab;
    const opened = openTab(window, { onState: send, ...options });
    opened.place(placed());
    tab = opened;
    return opened;
  };
  // The bar moves the tab on show. The agent drives only the first one, where a move takes the tab
  // from it before the page moves, as a click in the page does.
  const byPerson = async (move: () => void) => {
    const taken = latest === null || latest.shown === 0 ? options.personMoves() : undefined;
    move();
    await taken;
  };
  handle(window, CHANNELS.openPage, AddressTextSchema, async (typed) => {
    const address = addressToOpen(typed);
    if (address === undefined) return false;
    await byPerson(() => made().open(address));
    return true;
  });
  handle(window, CHANNELS.placeBrowser, PlaceSchema, (place) => {
    bounds = place ?? undefined;
    tab?.place(placed());
  });
  handle(window, CHANNELS.goBack, Schema.Undefined, () => byPerson(() => tab?.back()));
  handle(window, CHANNELS.goForward, Schema.Undefined, () => byPerson(() => tab?.forward()));
  handle(window, CHANNELS.reload, Schema.Undefined, () => byPerson(() => tab?.reload()));
  handle(window, CHANNELS.showTab, TabIndexSchema, (index) => tab?.show(index));
  handle(window, CHANNELS.closeTab, TabIndexSchema, (index) => tab?.close(index));
  handle(window, CHANNELS.setTabLook, LookSchema, (look) => tab?.look(look));
  // The picture goes to the app's own page alone, and is written nowhere. One taken as the tab
  // showed another page is of a page the person may not see now, so it is not given.
  handle(window, CHANNELS.pictureTab, Schema.Undefined, async () => {
    const before = moves;
    const picture = await tab?.picture();
    return picture === undefined || moves !== before ? null : picture;
  });
  handle(window, CHANNELS.getTabState, Schema.Undefined, () => latest);
  return { tab: () => made().page, currentTab: () => latest };
}
