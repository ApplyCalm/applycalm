// The main process's side of the built-in browser: the tabs of each application whose page waits for
// the person, and those the agent works in.
import { addressToOpen } from "@applycalm/browser-engine/address";
import { childPagesOf } from "@applycalm/browser-engine/child-tabs";
import type { PlaceDownload } from "@applycalm/browser-engine/downloads";
import type { FormWatch } from "@applycalm/browser-engine/held";
import type { SendWatch } from "@applycalm/browser-engine/send-watch";
import { pageUser } from "@applycalm/browser-engine/page-owners";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { setLook } from "@applycalm/browser-engine/look";
import {
  type BrowserTab,
  openTab,
  type TabOptions,
  type TabState,
} from "@applycalm/browser-engine/tab";
import { type BrowserWindow, type Input, type WebContents, webContents } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import {
  AddressTextSchema,
  type Bounds,
  type Look,
  LookSchema,
  pageOnShow,
  PlaceSchema,
  TabIndexSchema,
} from "../shared/browser.ts";
import { ApplicationIdSchema, SearchLinkSchema } from "../shared/job.ts";
import { runsOf } from "@applycalm/core/runs";
import { searchAddress } from "./job-search.ts";
import type { ServedProfiles } from "./browser-profiles-ipc.ts";
import { type KeptPages, type KeptTabs, keptTabs } from "./kept-tabs.ts";
import { profilePages } from "./profile-pages.ts";
import { serveFloating } from "./floating-tab.ts";
import { type LiveTabs, tabsForPhone } from "./live-tabs.ts";
import { type FormPageOptions, type FormPages, serveJobPages } from "./form-page-ipc.ts";
import { type ListTabs, listTabsOf } from "./find-open.ts";
import { showsList } from "./find-tabs.ts";
import { serveFind } from "./page-find.ts";
import { agentHas } from "./tab-driver.ts";
import type { Workspace } from "./workspace.ts";
import { handle } from "./ipc.ts";
import type { PageClosing } from "./job-page-close.ts";
import { type ClosesPages, servePageClose } from "./page-close-ipc.ts";
import { panePlace } from "./pane-place.ts";
import { leavesPage, takenByApp } from "./page-keys.ts";
import { type PersonReads, type ServedPointing, servePointing } from "./page-point.ts";
import { watchUses } from "./page-uses.ts";
import { looksAt, looksIn, type States, tabTells, type Tells } from "./tabs-told.ts";

function serveNavigation(
  window: BrowserWindow,
  workspace: Workspace,
  onShow: OnShow & FormPageOptions & ClosesPages & { readonly states: States },
  byPerson: ByPerson,
) {
  const { persons } = onShow;
  serveKeysTo(window, onShow);
  servePageClose(window, onShow);
  const forms = serveJobPages(window, workspace, onShow, (tab, to) =>
    byPerson(() => tab.open(to), { tab }),
  );
  handle(window, CHANNELS.openPage, AddressTextSchema, async (typed) => {
    const address = addressToOpen(typed);
    if (address === undefined) return false;
    const tab = persons();
    // Nothing they did on the page there is left.
    if (onShow.onFirst(tab)) tabOwners.movesOn(tab.page.id);
    await byPerson(() => tab.open(address), { tab });
    return true;
  });
  handle(window, CHANNELS.newTab, Schema.Undefined, () => {
    const tab = persons();
    // Its first page is another application's until a turn that starts there opens its own.
    if (tab !== onShow.now()) throw new Error("The pane does not show the application's tabs yet.");
    return tab.openNew();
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
    return persons().openSource(address, Number(application));
  });
  return forms;
}

/** A move of the person's in `tab`, or else in the tabs on show. */
type ByPerson = (
  move: () => void | Promise<void>,
  how?: { readonly named?: "reload"; readonly tab?: BrowserTab },
) => Promise<void>;

/** The browser bar's buttons, on the tabs on show. */
function serveBar(window: BrowserWindow, now: () => BrowserTab | undefined, byPerson: ByPerson) {
  handle(window, CHANNELS.goBack, Schema.Undefined, () => byPerson(() => now()?.back()));
  handle(window, CHANNELS.goForward, Schema.Undefined, () => byPerson(() => now()?.forward()));
  handle(window, CHANNELS.reload, Schema.Undefined, () =>
    byPerson(() => now()?.reload(), { named: "reload" }),
  );
  handle(window, CHANNELS.showTab, TabIndexSchema, (index) => now()?.show(index));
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
function serveKeys(window: BrowserWindow, reads: PersonReads, turned: () => void): ServedPointing {
  const find = serveFind(window);
  const forApp = appKeys(window);
  const pointing = servePointing(window, reads, turned);
  return {
    shows: (page) => {
      find.shows(page);
      pointing.shows(page);
    },
    opens: pointing.opens,
    points: pointing.points,
    takesKey: (input) => find.takesKey(input) || forApp(input) || pointing.takesKey(input),
    takesMouse: pointing.takesMouse,
  };
}

export interface BrowserOptions extends FormPageOptions, PageClosing {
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
  /** A page closed, so another application may have room now, or the tab of the one it `left`. */
  readonly pageClosed: (left?: number) => void;
  /** Called as the pane shows other tabs or none, with the application that is open. */
  readonly onSwitch: (application: number) => void;
  readonly forms: FormWatch;
  /** Called once the page of tab `tabId` crashed. */
  readonly onCrash: (tabId: number) => void;
  readonly personReads: PersonReads;
  /** Hears how each form the person sends ended. */
  readonly sends: SendWatch;
  /** Where the built reader of the person's presses is, which the page of each tab runs. */
  readonly pressReader: string;
  /** The words that let the person stop a page that opens box after box. */
  readonly noMoreBoxes: () => string;
  /** The look Settings gives every tab now, which the first tab starts in. */
  readonly look: () => Look;
  /** The browser profile the pages of each application open in. */
  readonly profiles: ServedProfiles;
  /** Hears each change of any tabs, and each begin and end of pointing at a field. */
  readonly turned: () => void;
}

export interface ServedBrowser extends FormPages {
  /** The page the agent's turns work on, made when first asked for. */
  readonly tab: () => WebContents;
  /** The first page of each set of tabs. */
  readonly pages: () => readonly WebContents[];
  readonly kept: KeptPages;
  readonly liveTabs: LiveTabs;
  /** The page on show for a look for jobs, and the tabs beside a list. */
  readonly find: ListTabs;
  /** The shown tab's latest state, or null while the open application has no page. */
  readonly currentTab: () => TabState | null;
  /** The application whose Workspace is open. */
  readonly openJob: () => number | undefined;
  /** Gives every open tab the look Settings changed to. Before a page opened there is none. */
  readonly lookAll: (look: Look) => void;
  /** Adds a new application in the browser profile its pages open in. */
  readonly adds: ServedProfiles["adds"];
  /** Makes a copy of an application, in the browser profile of that one. */
  readonly copies: ServedProfiles["copies"];
}

/** Calls `placeAt` with where the page puts the tab, and with nothing once it shows none. */
function servePlace(window: BrowserWindow, placeAt: (place: Bounds | undefined) => void): void {
  handle(window, CHANNELS.placeBrowser, PlaceSchema, (place) => placeAt(place ?? undefined));
  // A page that crashed gives no place up, and its tab would cover what the next one draws there.
  window.webContents.on("render-process-gone", () => placeAt(undefined));
}

/** Hears the state of the tabs on show, or that there are none. */
type Shows = (now?: { readonly state: TabState; readonly page: WebContents }) => void;

/** The tabs on show: those of the open application alone (docs/DESIGN.md, the browser pane). */
interface OnShow {
  readonly tabs: KeptTabs<BrowserTab>;
  /** The tabs for what the person opens now, made when the open application has none. */
  readonly persons: () => BrowserTab;
  readonly now: () => BrowserTab | undefined;
  readonly open: () => number | undefined;
  /** Whether `tab` shows its first page, the only one the agent drives. */
  readonly onFirst: (tab: BrowserTab) => boolean;
  readonly place: (place: Bounds | undefined) => void;
  /** Shows the tabs the open application has now. */
  readonly follow: () => void;
}

interface Start {
  readonly look: Look;
  /** Where the pane was last. */
  readonly place: Bounds | undefined;
  /** Called as its first page came to another address, failed to or crashed. */
  readonly moved: () => void;
  /** Tells an application's card that the page there moved, as it says whether the form is open. */
  readonly changed: (application: number) => void;
}

/** The size of a tab made before the window showed any pane, as for a job a phone started. */
const NO_PANE_YET: Bounds = { x: 0, y: 0, width: 1024, height: 768 };

/** Gives a new tab its look, and the size of the pane at `place`, hidden until it comes on show. */
function startsTab(tab: BrowserTab, { look, place, moved, changed }: Start) {
  const { page } = tab;
  const tells = () => {
    const application = tabOwners.ownerOf(page.id);
    if (application !== undefined) changed(application);
  };
  const went = () => {
    moved();
    tells();
  };
  page.on("did-navigate", went);
  page.on("did-fail-load", went);
  page.on("render-process-gone", went);
  // The agent's own steps on a page tell the card of themselves.
  page.on("did-navigate-in-page", () => {
    if (tabOwners.turnOf(page.id) === undefined) tells();
  });
  // The tab starts in the look Settings gives, as a tab of T3 Code's starts in its default. The
  // tabs report nothing for it: no page has opened, and the pane says so until one does.
  void setLook(tab.page, look);
  // The agent may work here while another application's tabs are on show. In a page with no
  // size, a read finds no label by where it is drawn.
  tab.place(place ?? NO_PANE_YET);
  tab.place(undefined);
  return tab;
}

type ShowOptions = Omit<BrowserOptions, "personReads"> &
  Omit<ServedPointing, "shows" | "points"> & { readonly states: States };

interface Making {
  readonly profile: string;
  /** The tabs the agent works in, if any yet. */
  readonly agents: () => BrowserTab | undefined;
  readonly told: Tells;
}

/** Makes tabs in a browser profile. */
function madeTab(
  window: BrowserWindow,
  options: Omit<TabOptions, "profile" | "agentHas" | "onState">,
  { profile, agents, told }: Making,
): BrowserTab {
  const tab: BrowserTab = openTab(window, {
    ...options,
    profile,
    agentHas,
    // The agent works in its own tabs alone, so a tab a page opens in others is the person's.
    personDrives: () => tab !== agents() || options.personDrives(),
    onState: (state, page) => told(tab, { state, page }),
  });
  return tab;
}

/** A list of jobs stays as a page looked at does, while the applications made from it work. */
const looksOrLists = (states: States) => (tab: BrowserTab) =>
  showsList(states, tab) || looksIn(states)(tab);

const given = (tab: BrowserTab, to?: number) => tab.closeOtherSources(to);

/** The tabs of the window, one set on show at a time, whose state goes to `send`. */
function tabsOnShow(
  window: BrowserWindow,
  { look, holdsPage, onSwitch, opens, states, profiles, ...options }: ShowOptions,
  send: Shows,
): OnShow {
  const pane = panePlace(window);
  let open: number | undefined;
  let shown: BrowserTab | undefined;
  const make = (profile: string): BrowserTab =>
    startsTab(
      madeTab(window, options, { profile, agents: () => tabs.made(), told }),
      // The tab passed to an application shows once the page there is that application's.
      { look: look(), place: pane.last(), moved: () => follow(), changed: options.changed },
    );
  const { told, close } = tabTells(states, options, (tab, on) => {
    if (tab !== shown) return;
    if (on === undefined) shown = undefined;
    send(on);
  });
  const alone = (tab: BrowserTab) => (states.get(tab)?.tabs.length ?? 0) <= 1;
  const looked = looksOrLists(states);
  const sets = { open: make, close, profileOf: profiles.of, alone, looked, given };
  const tabs = keptTabs(sets, holdsPage, (page) => childPagesOf(page), pageUser);
  /** Shows the tabs the open application has now. Those that `stay` were on show for it already. */
  const follow = (stay = shown) => {
    if (window.isDestroyed()) return;
    const next = tabs.onShow(open, stay);
    if (next === shown) return;
    shown?.place(undefined);
    shown = next;
    next?.place(pane.now());
    // Tells the pane the state of the tabs it shows now. One that opened no page yet has none.
    const state = next && states.get(next);
    if (state === undefined) send();
    else next?.show(state.shown);
    if (open !== undefined) onSwitch(open);
  };
  followApplication(window, (application) => {
    const stay = application === open ? shown : undefined;
    open = application;
    opens(application);
    for (const tab of tabs.all()) tab.closeOtherSources(application);
    follow(stay);
  });
  const stop = tabOwners.onBind(() => follow());
  window.once("closed", stop);
  return {
    tabs,
    persons: () => {
      const tab = tabs.persons(open);
      follow();
      return tab;
    },
    now: () => shown,
    open: () => open,
    onFirst: (tab) => (states.get(tab)?.shown ?? 0) === 0,
    place: (place) => {
      const at = pane.move(place);
      shown?.place(at);
    },
    follow,
  };
}

/** Gives the keys to the page on show, as Review the form and the app's shortcut do. */
function serveKeysTo(
  window: BrowserWindow,
  { tabs, now, states }: OnShow & { readonly states: States },
): void {
  // Review the form gives the keys to the page as T3 Code's preview takes them (Manager.ts). On
  // macOS Electron brings the window forward with them, so a window the person is not in keeps
  // its place. Only tabs that a turn of this application had show its form.
  handle(window, CHANNELS.reviewForm, ApplicationIdSchema, (application) => {
    const tab = tabs.of(Number(application));
    if (tab === undefined || tab !== now() || tab.page.isDestroyed()) return false;
    if (states.get(tab)?.emptied === true) return false;
    if (tabOwners.turnOf(tab.page.id) === undefined) return false;
    tab.show(0);
    if (window.isFocused() && !tab.page.isFocused()) tab.page.focus();
    return true;
  });
  handle(window, CHANNELS.focusPage, Schema.Undefined, () => now()?.focus() === true);
}

/** What the runs ask of the tabs. `turned` hears that the agent has others to work in. */
const keptPages = (
  { tabs, now, open, follow, onFirst, states }: OnShow & { readonly states: States },
  turned: () => void,
): KeptPages => ({
  room: tabs.room,
  waiting: tabs.waiting,
  holders: tabs.holders,
  take: (application) => {
    tabs.take(application);
    follow();
    // A page the person opened to look at, as from the site card, would hide the one filled.
    const tab = tabs.of(application);
    // So would one left on show as the person closed the first.
    if (tab !== undefined && (looksAt(states, tab) || states.get(tab)?.emptied === true))
      tab.show(0);
    turned();
  },
  given: (id) => {
    const shows = id === open() ? now() : undefined;
    const own = tabs.onShow(id, shows);
    // The agent works in the first tab alone, so the person sees it take over there.
    if (own !== undefined && own === shows && !onFirst(own)) own.show(0);
    // A tab whose page the person closed gives no page, so the turn opens its own.
    return own !== undefined && states.get(own)?.emptied ? undefined : tabs.given(id, shows);
  },
  agentTabs: tabs.agentTabs,
  showsAgents: () => now() !== undefined && now() === tabs.made(),
});

/** Nothing waits for the tellings: a tab whose renderer crashed is told when its next one comes. */
function looksAll(tabs: readonly BrowserTab[], chosen: Look) {
  for (const one of tabs) void one.lookAll(chosen);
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
  let looksSmall: (() => void) | undefined;
  const turned = () => {
    served.turned();
    looksSmall?.();
  };
  const { personReads, ...options } = { ...served, turned };
  const states: States = new Map();
  let latest: TabState | null = null;
  // How often the tab on show or its address changed, by every report of the tabs.
  let moves = 0;
  const { shows, points, ...takes } = serveKeys(window, personReads, options.turned);
  const onShow = tabsOnShow(window, { ...options, ...takes, states }, (on) => {
    const state = on?.state ?? null;
    if (latest === null || state === null || pageOnShow(latest) !== pageOnShow(state)) moves += 1;
    latest = state;
    shows(on?.page);
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.tabState, state);
  });
  const { tabs, now } = onShow;
  // The bar moves the tab on show. The agent drives only its first one, where a move takes the tab
  // from it before the page moves, as a click in the page does.
  const byPerson: ByPerson = async (move, { named, tab = now() } = {}) => {
    if (tab === undefined) return;
    const first = onShow.onFirst(tab);
    const agents = first && tab === tabs.made();
    const owner = tabOwners.ownerOf(tab.page.id);
    if (owner !== undefined) options.personUses(owner);
    // A fill about to start would take this tab too.
    if (first && !agents && owner !== undefined) options.keptTabMoved(owner);
    await Promise.all([agents ? options.personMoves(named) : undefined, move()]);
  };
  watchUses(options.personUses);
  const forms = serveNavigation(window, workspace, { ...options, ...onShow, states }, byPerson);
  servePlace(window, onShow.place);
  serveBar(window, now, byPerson);
  // The picture goes to the app's own page alone, and is written nowhere. One taken as the tab
  // showed another page is of a page the person may not see now, so it is not given.
  handle(window, CHANNELS.pictureTab, Schema.Undefined, async () => {
    const before = moves;
    const picture = await now()?.picture();
    return picture === undefined || moves !== before ? null : picture;
  });
  options.profiles.serve(profilePages({ ...onShow, states, byPerson }));
  const liveTabs = tabsForPhone({ window, tabs, states, points, byPerson, turned });
  looksSmall = serveFloating(window, liveTabs);
  handle(window, CHANNELS.getTabState, Schema.Undefined, () => latest);
  return {
    tab: () => tabs.agents().page,
    pages: () => tabs.all().map((one) => one.page),
    kept: keptPages({ ...onShow, states }, options.turned),
    ...forms,
    liveTabs,
    find: listTabsOf({ ...options, ...onShow, states, pageOf: (id) => webContents.fromId(id) }),
    currentTab: () => latest,
    openJob: onShow.open,
    lookAll: (chosen) => looksAll(tabs.all(), chosen),
    adds: options.profiles.adds,
    copies: options.profiles.copies,
  };
}
