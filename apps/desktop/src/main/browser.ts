// The main process's side of the built-in browser: one tab for the open application.
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { PlaceDownload } from "@applycalm/browser-engine/downloads";
import type { FormWatch } from "@applycalm/browser-engine/held";
import type { SendWatch } from "@applycalm/browser-engine/send-watch";
import { setLook } from "@applycalm/browser-engine/look";
import { type BrowserTab, openTab, type TabState } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { BrowserWindow, Input, WebContents } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import {
  AddressTextSchema,
  type Bounds,
  type Look,
  LookSchema,
  PlaceSchema,
  TabIdSchema,
  TabIndexSchema,
  toWindowPixels,
} from "../shared/browser.ts";
import { ApplicationIdSchema, SearchLinkSchema } from "../shared/job.ts";
import { runsOf } from "@applycalm/core/runs";
import { searchAddress } from "./job-search.ts";
import { serveFind } from "./page-find.ts";
import { agentHas } from "./tab-driver.ts";
import type { Workspace } from "./workspace.ts";
import { handle } from "./ipc.ts";
import { leavesPage, takenByApp } from "./page-keys.ts";
import { type PersonReads, type ServedPointing, servePointing } from "./page-point.ts";

function serveNavigation(
  window: BrowserWindow,
  workspace: Workspace,
  made: () => BrowserTab,
  byPerson: (move: () => void | Promise<void>) => Promise<void>,
) {
  handle(window, CHANNELS.openPage, AddressTextSchema, async (typed) => {
    const address = addressToOpen(typed);
    if (address === undefined) return false;
    await byPerson(() => made().open(address));
    return true;
  });
  handle(window, CHANNELS.openSearchLink, SearchLinkSchema, async ({ application, link }) => {
    const address = searchAddress(link);
    if (!address) return false;
    const runs = await workspace(runsOf(Number(application)));
    const found = runs.some(({ events }) =>
      events.some(
        (event) =>
          event.kind === "step" && event.step === "foundJob" && event.links?.includes(link),
      ),
    );
    // The person may have left this application or quit while the search history loaded.
    if (!found || window.isDestroyed()) return false;
    if (new URL(window.webContents.getURL()).hash !== `#workspace/${application}`) return false;
    return made().openSource(address, Number(application));
  });
}

function followApplication(window: BrowserWindow, tab: BrowserTab) {
  const follow = (url: string, inPage: boolean) => {
    const { hash } = new URL(url);
    // After a reload Settings has no application behind it to return to.
    if (inPage && (hash === "#settings" || hash.startsWith("#settings/"))) return;
    const id = /^#workspace\/(\d{1,9})$/.exec(hash)?.[1];
    tab.closeOtherSources(id === undefined ? undefined : Number(id));
  };
  window.webContents.on("did-navigate", (_event, url) => follow(url, false));
  window.webContents.on("did-navigate-in-page", (_event, url, mainFrame) => {
    if (mainFrame) follow(url, true);
  });
}

/** Sends the app each of its shortcuts pressed in a page, with the keys when it needs them. */
function appKeys(window: BrowserWindow) {
  const mac = process.platform === "darwin";
  return (input: Input): boolean => {
    const press = takenByApp(input, mac);
    if (press === undefined) return false;
    if (input.isAutoRepeat || window.isDestroyed()) return true;
    const width = window.getContentBounds().width / window.webContents.getZoomFactor();
    // On macOS Electron brings the window forward with them, so only a window the person is in.
    if (leavesPage(press, mac, width) && window.isFocused()) window.webContents.focus();
    window.webContents.send(CHANNELS.pageKey, press);
    return true;
  };
}

/**
 * Find on page and pointing at a field, with what the app takes from a page for them: the keys of
 * find, its other shortcuts, and the plain keys and the mouse while the person points.
 */
function serveKeys(window: BrowserWindow, reads: PersonReads): ServedPointing {
  const find = serveFind(window);
  const forApp = appKeys(window);
  const pointing = servePointing(window, reads);
  return {
    shows: (page) => {
      find.shows(page);
      pointing.shows(page);
    },
    takesKey: (input) => find.takesKey(input) || forApp(input) || pointing.takesKey(input),
    takesMouse: pointing.takesMouse,
  };
}

export interface BrowserOptions {
  /** Where each file a page of the tabs downloads is saved. */
  readonly downloads: PlaceDownload;
  /** Whether no turn of the agent's is at work, or the person took the tab, so a form may post. */
  readonly personDrives: () => boolean;
  /**
   * The person moved the first tab from the browser bar, so it is theirs as this is called, and
   * this answers once the turn that drove it has ended (ARCHITECTURE §4.3). A Reload is named, as
   * one of a page that crashed leaves the question of the turn the crash ended open.
   */
  readonly personMoves: (move?: "reload") => Promise<void>;
  readonly forms: FormWatch;
  /** Called once the page of tab `tabId` crashed. */
  readonly onCrash: (tabId: number) => void;
  readonly personReads: PersonReads;
  /** Hears how each form the person sends ended. */
  readonly sends: SendWatch;
  /** The words that let the person stop a page that opens box after box. */
  readonly noMoreBoxes: () => string;
  /** The look Settings gives every tab now, which the first tab starts in. */
  readonly look: () => Look;
}

export interface ServedBrowser {
  readonly tab: () => WebContents;
  /** The shown tab's latest state, or null before any page opened. */
  readonly currentTab: () => TabState | null;
  /** Gives every open tab the look Settings changed to. Before a page opened there is none. */
  readonly lookAll: (look: Look) => void;
}

/** Calls `placeAt` with where the page puts the tab, and with nothing once it shows none. */
function servePlace(window: BrowserWindow, placeAt: (place: Bounds | undefined) => void): void {
  handle(window, CHANNELS.placeBrowser, PlaceSchema, (place) => placeAt(place ?? undefined));
  // A page that crashed gives no place up, and its tab would cover what the next one draws there.
  window.webContents.on("render-process-gone", () => placeAt(undefined));
}

/**
 * Answers the page's browser calls, and gives the first tab's page to a run. The tabs are made
 * when the first page opens, by the person or by a run.
 */
export function serveBrowser(
  window: BrowserWindow,
  workspace: Workspace,
  served: BrowserOptions,
): ServedBrowser {
  const { look: ofSettings, personReads, ...options } = served;
  let tab: BrowserTab | undefined;
  let bounds: Bounds | undefined;
  let latest: TabState | null = null;
  // How often the tab on show or its address changed, by every report of the tabs.
  let moves = 0;
  // The page sends its own pixels. The window's zoom is read each time, as the person may change it.
  const placed = () =>
    bounds === undefined ? undefined : toWindowPixels(bounds, window.webContents.getZoomFactor());
  const { shows, ...takes } = serveKeys(window, personReads);
  const send = (state: TabState, shown: WebContents) => {
    if (latest?.shown !== state.shown || latest.address !== state.address) moves += 1;
    latest = state;
    shows(shown);
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.tabState, state);
  };
  const made = () => {
    if (tab !== undefined) return tab;
    const opened = openTab(window, { onState: send, ...takes, agentHas, ...options });
    followApplication(window, opened);
    opened.place(placed());
    // The tab starts in the look Settings gives, as a tab of T3 Code's starts in its default. The
    // tabs report nothing for it: no page has opened, and the pane says so until one does.
    void setLook(opened.page, ofSettings());
    tab = opened;
    return opened;
  };
  // The bar moves the tab on show. The agent drives only the first one, where a move takes the tab
  // from it before the page moves, as a click in the page does.
  const byPerson = async (move: () => void | Promise<void>, named?: "reload") => {
    const taken = latest === null || latest.shown === 0 ? options.personMoves(named) : undefined;
    await Promise.all([taken, move()]);
  };
  serveNavigation(window, workspace, made, byPerson);
  servePlace(window, (place) => {
    bounds = place;
    tab?.place(placed());
  });
  handle(window, CHANNELS.goBack, Schema.Undefined, () => byPerson(() => tab?.back()));
  handle(window, CHANNELS.goForward, Schema.Undefined, () => byPerson(() => tab?.forward()));
  handle(window, CHANNELS.reload, Schema.Undefined, () => byPerson(() => tab?.reload(), "reload"));
  handle(window, CHANNELS.showTab, TabIndexSchema, (index) => tab?.show(index));
  handle(window, CHANNELS.closeTab, TabIdSchema, (id) => tab?.close(id));
  handle(window, CHANNELS.setTabLook, LookSchema, (look) => tab?.look(look));
  // The picture goes to the app's own page alone, and is written nowhere. One taken as the tab
  // showed another page is of a page the person may not see now, so it is not given.
  handle(window, CHANNELS.pictureTab, Schema.Undefined, async () => {
    const before = moves;
    const picture = await tab?.picture();
    return picture === undefined || moves !== before ? null : picture;
  });
  // Review the form gives the keys to the page as T3 Code's preview takes them (Manager.ts). On
  // macOS Electron brings the window forward with them, so a window the person is not in keeps
  // its place. The first tab is shared, so it is shown only while a turn of this application has it.
  handle(window, CHANNELS.reviewForm, ApplicationIdSchema, (application) => {
    if (tab === undefined || tab.page.isDestroyed()) return false;
    if (tabOwners.ownerOf(tab.page.id) !== Number(application)) return false;
    tab.show(0);
    if (window.isFocused() && !tab.page.isFocused()) tab.page.focus();
    return true;
  });
  handle(window, CHANNELS.focusPage, Schema.Undefined, () => tab?.focus() === true);
  handle(window, CHANNELS.getTabState, Schema.Undefined, () => latest);
  // Nothing waits for the tellings: a tab whose renderer crashed is told when its next one comes.
  const lookAll = (chosen: Look) => void tab?.lookAll(chosen);
  return { tab: () => made().page, currentTab: () => latest, lookAll };
}
