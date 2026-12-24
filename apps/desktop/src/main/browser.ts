// The main process's side of the built-in browser: the tabs of each application whose page waits for
// the person, and those the agent works in.
import { addressToOpen } from "@applycalm/browser-engine/address";
import { childPagesOf } from "@applycalm/browser-engine/child-tabs";
import type { PlaceDownload } from "@applycalm/browser-engine/downloads";
import type { FormWatch } from "@applycalm/browser-engine/held";
import type { SendWatch } from "@applycalm/browser-engine/send-watch";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { setLook } from "@applycalm/browser-engine/look";
import { type BrowserTab, openTab, type TabState } from "@applycalm/browser-engine/tab";
import type { BrowserWindow, Input, WebContents } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import {
  AddressTextSchema,
  type Bounds,
  type Look,
  LookSchema,
  pageOnShow,
  PlaceSchema,
  TabIdSchema,
  TabIndexSchema,
  toWindowPixels,
} from "../shared/browser.ts";
import { ApplicationIdSchema, SearchLinkSchema } from "../shared/job.ts";
import { runsOf } from "@applycalm/core/runs";
import { searchAddress } from "./job-search.ts";
import { type KeptPages, type KeptTabs, keptTabs } from "./kept-tabs.ts";
import { serveFind } from "./page-find.ts";
import { agentHas } from "./tab-driver.ts";
import type { Workspace } from "./workspace.ts";
import { handle } from "./ipc.ts";
import { leavesPage, takenByApp } from "./page-keys.ts";
import { type PersonReads, type ServedPointing, servePointing } from "./page-point.ts";
import { watchUses } from "./page-uses.ts";

function serveNavigation(
  window: BrowserWindow,
  workspace: Workspace,
  onShow: () => BrowserTab,
  byPerson: ByPerson,
) {
  handle(window, CHANNELS.openPage, AddressTextSchema, async (typed) => {
    const address = addressToOpen(typed);
    if (address === undefined) return false;
    await byPerson(() => onShow().open(address));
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
    return onShow().openSource(address, Number(application));
  });
}

type ByPerson = (move: () => void | Promise<void>, named?: "reload") => Promise<void>;

/** The browser bar's buttons, on the tabs on show. */
function serveBar(window: BrowserWindow, now: () => BrowserTab | undefined, byPerson: ByPerson) {
  handle(window, CHANNELS.goBack, Schema.Undefined, () => byPerson(() => now()?.back()));
  handle(window, CHANNELS.goForward, Schema.Undefined, () => byPerson(() => now()?.forward()));
  handle(window, CHANNELS.reload, Schema.Undefined, () =>
    byPerson(() => now()?.reload(), "reload"),
  );
  handle(window, CHANNELS.showTab, TabIndexSchema, (index) => now()?.show(index));
  handle(window, CHANNELS.closeTab, TabIdSchema, (id) => now()?.close(id));
  handle(window, CHANNELS.setTabLook, LookSchema, (look) => now()?.look(look));
}

/** Tells `open` of the application whose Workspace the window shows, or of none. */
function followApplication(window: BrowserWindow, open: (application?: number) => void) {
  const follow = (url: string, inPage: boolean) => {
    const { hash } = new URL(url);
    // After a reload Settings has no application behind it to return to.
    if (inPage && (hash === "#settings" || hash.startsWith("#settings/"))) return;
    const id = /^#workspace\/(\d{1,9})$/.exec(hash)?.[1];
    open(id === undefined ? undefined : Number(id));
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
    opens: pointing.opens,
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
  /** The person moved the first tab of `application` from the browser bar, beside the agent's. */
  readonly keptTabMoved: (application: number) => void;
  /** Whether the page of `application` waits for the person, so no other's turn may use its tabs. */
  readonly holdsPage: (application: number) => boolean;
  /** The person pressed in a page of `application`, or moved it from the browser bar. */
  readonly personUses: (application: number) => void;
  /** Called as the pane shows the tabs of another application, with the one that is open. */
  readonly onSwitch: (application: number) => void;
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
  /** The page the agent's turns work on, made when first asked for. */
  readonly tab: () => WebContents;
  /** The first page of each set of tabs. */
  readonly pages: () => readonly WebContents[];
  readonly kept: KeptPages;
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

type Shows = (state: TabState, page: WebContents) => void;

/** The tabs on show: those of the open application, or else the agent's. */
interface OnShow {
  readonly tabs: KeptTabs<BrowserTab>;
  /** The tabs on show, made when there are none. */
  readonly made: () => BrowserTab;
  readonly now: () => BrowserTab | undefined;
  readonly place: (place: Bounds | undefined) => void;
  /** Shows the tabs the open application has now. */
  readonly follow: () => void;
}

/** Gives a new tab its look, and the size of the pane at `place`, hidden until it comes on show. */
function startsTab(tab: BrowserTab, look: Parameters<typeof setLook>[1], place?: Bounds) {
  // The tab starts in the look Settings gives, as a tab of T3 Code's starts in its default. The
  // tabs report nothing for it: no page has opened, and the pane says so until one does.
  void setLook(tab.page, look);
  // The agent may work here while another application's tabs are on show. In a page with no
  // size, a read finds no label by where it is drawn.
  tab.place(place);
  tab.place(undefined);
  return tab;
}

/** The tabs of the window, one set on show at a time, whose state goes to `send`. */
function tabsOnShow(
  window: BrowserWindow,
  { look, holdsPage, onSwitch, ...options }: Omit<BrowserOptions, "personReads">,
  { opens, ...takes }: Omit<ServedPointing, "shows">,
  send: Shows,
): OnShow {
  let bounds: Bounds | undefined;
  // Where the pane was last, as it gives no place while the person is on another screen.
  let last: Bounds | undefined;
  let open: number | undefined;
  let shown: BrowserTab | undefined;
  const states = new Map<BrowserTab, TabState>();
  // The page sends its own pixels. The window's zoom is read each time, as the person may change it.
  const placed = (at = bounds) =>
    at === undefined ? undefined : toWindowPixels(at, window.webContents.getZoomFactor());
  const make = () => {
    const tab: BrowserTab = openTab(window, {
      ...options,
      ...takes,
      agentHas,
      // The agent works in its own tabs alone, so a tab a page opens in others is the person's.
      personDrives: () => tab !== tabs.made() || options.personDrives(),
      onState: (state, page) => {
        states.set(tab, state);
        if (tab === shown) send(state, page);
      },
    });
    return startsTab(tab, look(), placed(last));
  };
  const tabs = keptTabs(make, holdsPage, (page) => childPagesOf(page));
  const follow = () => {
    const next = tabs.of(open) ?? tabs.made();
    if (next === undefined || next === shown) return;
    const before = shown;
    shown = next;
    before?.place(undefined);
    next.place(placed());
    if (before === undefined) return;
    // Tells the pane the state of the tabs it shows now.
    next.show(states.get(next)?.shown ?? 0);
    if (open !== undefined) onSwitch(open);
  };
  followApplication(window, (application) => {
    open = application;
    opens(application);
    for (const tab of tabs.all()) tab.closeOtherSources(application);
    follow();
  });
  return {
    tabs,
    made: () => {
      tabs.agents();
      follow();
      return shown ?? tabs.agents();
    },
    now: () => shown,
    place: (place) => {
      bounds = place;
      last = place ?? last;
      shown?.place(placed());
    },
    follow,
  };
}

/** Gives the keys to the page on show, as Review the form and the app's shortcut do. */
function serveKeysTo(window: BrowserWindow, { tabs, now }: OnShow): void {
  // Review the form gives the keys to the page as T3 Code's preview takes them (Manager.ts). On
  // macOS Electron brings the window forward with them, so a window the person is not in keeps
  // its place. Only tabs whose first page is this application's show for it.
  handle(window, CHANNELS.reviewForm, ApplicationIdSchema, (application) => {
    const tab = tabs.of(Number(application));
    if (tab === undefined || tab !== now() || tab.page.isDestroyed()) return false;
    tab.show(0);
    if (window.isFocused() && !tab.page.isFocused()) tab.page.focus();
    return true;
  });
  handle(window, CHANNELS.focusPage, Schema.Undefined, () => now()?.focus() === true);
}

/**
 * Answers the page's browser calls, and gives the agent's page to a run. The tabs are made when
 * the first page opens, by the person or by a run.
 */
export function serveBrowser(
  window: BrowserWindow,
  workspace: Workspace,
  served: BrowserOptions,
): ServedBrowser {
  const { personReads, ...options } = served;
  let latest: TabState | null = null;
  // How often the tab on show or its address changed, by every report of the tabs.
  let moves = 0;
  const { shows, ...takes } = serveKeys(window, personReads);
  const onShow = tabsOnShow(window, options, takes, (state, page) => {
    if (latest === null || pageOnShow(latest) !== pageOnShow(state)) moves += 1;
    latest = state;
    shows(page);
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.tabState, state);
  });
  const { tabs, now } = onShow;
  const showsAgents = () => now() === tabs.made();
  // The bar moves the tab on show. The agent drives only its first one, where a move takes the tab
  // from it before the page moves, as a click in the page does.
  const byPerson: ByPerson = async (move, named) => {
    const first = latest === null || latest.shown === 0;
    const agents = first && showsAgents();
    const owner = tabOwners.ownerOf(now()?.page.id ?? -1);
    if (owner !== undefined) options.personUses(owner);
    // A fill about to start would take this tab too.
    if (first && !agents && owner !== undefined) options.keptTabMoved(owner);
    await Promise.all([agents ? options.personMoves(named) : undefined, move()]);
  };
  watchUses(options.personUses);
  serveNavigation(window, workspace, onShow.made, byPerson);
  servePlace(window, onShow.place);
  serveBar(window, now, byPerson);
  // The picture goes to the app's own page alone, and is written nowhere. One taken as the tab
  // showed another page is of a page the person may not see now, so it is not given.
  handle(window, CHANNELS.pictureTab, Schema.Undefined, async () => {
    const before = moves;
    const picture = await now()?.picture();
    return picture === undefined || moves !== before ? null : picture;
  });
  serveKeysTo(window, onShow);
  handle(window, CHANNELS.getTabState, Schema.Undefined, () => latest);
  return {
    tab: () => {
      onShow.made();
      return tabs.agents().page;
    },
    pages: () => tabs.all().map((one) => one.page),
    kept: {
      room: tabs.room,
      take: (application) => {
        tabs.take(application);
        onShow.follow();
      },
      pageOf: tabs.pageOf,
      agentTabs: tabs.agentTabs,
      showsAgents,
    },
    currentTab: () => latest,
    // Nothing waits for the tellings: a tab whose renderer crashed is told when its next one comes.
    lookAll: (chosen) => {
      for (const one of tabs.all()) void one.lookAll(chosen);
    },
  };
}
