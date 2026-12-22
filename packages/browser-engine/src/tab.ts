// The application's browser tabs: native views inside the app's window, on the saved profile's
// session. The first is the tab the agent uses. A popup or new window of a page opens as a tab
// after it (ARCHITECTURE §4.5).
import {
  app,
  type BrowserWindow,
  type HandlerDetails,
  type OnBeforeRequestListenerDetails,
  type Session,
  session,
  type WebContents,
  WebContentsView,
  type WebContentsWillFrameNavigateEventParams,
  type WindowOpenHandlerResponse,
  webContents as contents,
} from "electron";
import { pageLeft, pressCarried, pressTried, waitsStill } from "./agent-press.ts";
import { boxIsPersons, byPerson, followHands, inheritHands } from "./box-owner.ts";
import { watchBoxes } from "./boxes.ts";
import { presentAsChrome, sendHints } from "./chrome-agent.ts";
import { closeOtherSources, registerChildTab } from "./child-tabs.ts";
import { place, placing } from "./downloads.ts";
import { type Look, lookOf, pictureOf, setLook } from "./look.ts";
import { failedLoadOf } from "./failed-load.ts";
import { openAddress, pageName, preparing } from "./first-page.ts";
import { LOAD_LIMIT_MS } from "./navigate.ts";
import { frameWatchOf } from "./frames.ts";
import { onceATurn } from "./once-a-turn.ts";
import { type Answer, type FormWatch, followForms, loadsPage, movedOff, passes } from "./held.ts";
import { followOpenings, personMoves, personOpens } from "./opening.ts";
import { ABORTED, followPages, inheritPage } from "./page-owners.ts";
import { refusePost } from "./posts.ts";
import { carryPress, mayPost, watchPresses } from "./presses.ts";
import { watchKeys } from "./keys.ts";
import { refuse, watchedBy, watchSent, weighOther } from "./sent.ts";
import { tabOwners } from "./tab-owners.ts";

/** The saved profile's session, so sign-ins survive a restart (ARCHITECTURE §4.1). */
export const PROFILE_PARTITION = "persist:applycalm-profile-1";

/** One of the application's tabs, as the tab strip names it. */
export interface TabName {
  /** The tab's own page, which stays its page wherever the tab stands in the strip. */
  readonly id: number;
  readonly title: string;
  readonly address: string;
}

/** What the page shows of the tabs: the tab on show, and the name of each. */
export interface TabState {
  readonly address: string;
  readonly title: string;
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
  readonly loading: boolean;
  /** Chromium's description of why the last page did not open, such as ERR_NAME_NOT_RESOLVED. */
  readonly failed?: string;
  /** Every tab, the agent's first, then those its pages opened, in the order they opened. */
  readonly tabs: readonly TabName[];
  /** The tab on show, by its place in `tabs`. */
  readonly shown: number;
  /** The look of the tab on show: the app's own appearance, or Light or Dark for this tab. */
  readonly look: Look;
}

/** Where the view sits in the window, in the window's own pixels. */
export interface Bounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface BrowserTab {
  /** The first tab's page, which the agent reads through the relay (snapshot.ts). */
  readonly page: WebContents;
  /** Opens `address` in the tab on show, as back, forward and reload act on it. */
  readonly open: (address: URL) => Promise<void>;
  readonly openSource: (address: URL, application: number) => Promise<boolean>;
  readonly closeOtherSources: (application: number | undefined) => void;
  readonly back: () => void;
  readonly forward: () => void;
  readonly reload: () => void | Promise<void>;
  /** Shows the tab on show at these bounds, or hides every tab when the page shows no browser. */
  readonly place: (bounds: Bounds | undefined) => void;
  /** Shows the tab at `index` of the state's `tabs`. */
  readonly show: (index: number) => void;
  /** Closes the tab of the page `id`, one a page opened. The first tab stays. */
  readonly close: (id: number) => void;
  /** Sets the look of the tab on show, and ends once its page is told (look.ts). */
  readonly look: (look: Look) => Promise<void>;
  /** Sets the look of every tab, as a change of the look Settings gives them does. */
  readonly lookAll: (look: Look) => Promise<void>;
  /** A picture of the page on show, a PNG in base64, or none when it has no page to draw. */
  readonly picture: () => Promise<string | undefined>;
}

/** A download a page on `tabId` starts, of the file it names `name`. */
export interface ComingDownload {
  readonly name: string;
  readonly tabId: number;
  /** The bytes its answer declared, or 0 when it declared none. */
  readonly total: number;
  /** Cancels it, and its place's `ended` follows. */
  readonly stop: () => void;
}

/** Where the tab saves a file a page downloads while it comes, and what follows once it ends. */
export interface DownloadPlace {
  /** A path of the download's own, outside every folder an upload may read. */
  readonly path: string;
  /** Called with the bytes that came so far, each time more came. */
  readonly came: (bytes: number) => void;
  /** Called once the download ended, with whether the whole file came, and its bytes. */
  readonly ended: (completed: boolean, bytes: number) => void;
}

/** The place for a download, or undefined to cancel it. */
export type PlaceDownload = (download: ComingDownload) => DownloadPlace | undefined;

export interface TabOptions {
  /** Called with the tabs' state after each change. The titles set while one waits share it. */
  readonly onState: (state: TabState) => void;
  /** Where a file that a page of any of the tabs downloads is saved. */
  readonly downloads: PlaceDownload;
  /** Whether the person drives the tabs, so a tab a page opens shows at once. */
  readonly personDrives: () => boolean;
  /**
   * Whether a turn at work has its tools on the pages of tab `tabId`'s application, and the tab is
   * not the person's, so a box a page opens there is the agent's (ARCHITECTURE §4.3).
   */
  readonly agentHas: (tabId: number) => boolean;
  /**
   * What Electron offers the person beside the second box a page opens and each after it, in their
   * language: to have the next ones closed with Cancel unseen.
   */
  readonly noMoreBoxes: () => string;
  /** Who shows a form the guard refused, held for the person's Send it (ARCHITECTURE §4.4). */
  readonly forms: FormWatch;
}

const locked = new WeakSet<Session>();

// For each frame that a page of another tab sent somewhere, by the frame's id, that page and the
// address: a page can send its form into a window it named, and the form leaves on that page's
// presses (§4.4). No page when the frame that sent it was removed, so no press counts for it.
// Each frame has its own note, so another frame's navigation changes none.
const sentInto = new Map<
  number,
  { readonly url: string; readonly page: WebContents | undefined }
>();

/** An address without its fragment, which a request leaves out. */
const unhashed = (url: string): string => url.split("#", 1)[0] ?? url;

/**
 * Notes which tab's page starts the navigation of `details` in `page`, when it is not `page`:
 * another tab's, or none known once the frame that started it was removed.
 */
function noteSender(page: WebContents, details: WebContentsWillFrameNavigateEventParams): void {
  if (details.frame === null) return;
  const id = details.frame.frameTreeNodeId;
  const from = details.initiator ? contents.fromFrame(details.initiator) : undefined;
  if (from === page) sentInto.delete(id);
  else sentInto.set(id, { url: unhashed(details.url), page: from });
}

/**
 * The page whose form `details` carries: the other tab's that sent its frame there, or its own.
 * None when that page is not known, or sent the frame to another address, so the form leaves on
 * no press.
 */
function senderOf(
  page: WebContents,
  details: OnBeforeRequestListenerDetails,
): WebContents | undefined {
  const id = details.frame?.frameTreeNodeId;
  const sent = id === undefined ? undefined : sentInto.get(id);
  if (id === undefined || sent === undefined) return page;
  sentInto.delete(id);
  return sent.url === unhashed(details.url) ? sent.page : undefined;
}

// The address of the form each tab a page opened was to post, when the guard refused that form
// as the tab opened. That form is held whatever the person presses before its request comes.
const refusedOpenings = new WeakMap<WebContents, string>();

/** Whether `details` is the opening form of `page`'s tab, which the guard refused as it opened. */
function refusedOpening(page: WebContents, details: OnBeforeRequestListenerDetails): boolean {
  const url = refusedOpenings.get(page);
  // The first form a tab sends is the one it opened with, so the mark lasts for that one only.
  refusedOpenings.delete(page);
  return url === unhashed(details.url) && details.resourceType === "mainFrame";
}

/**
 * Lets the form of `details`, sent in a page's own window or a frame of it, go only on the person's
 * own press (ARCHITECTURE §4.4). A refused form is held for Send it when a line can show it, and
 * cancelled otherwise. A form sent to a new window is weighed where it opens, then held there.
 */
function weigh(details: OnBeforeRequestListenerDetails, answer: Answer): void {
  if (passes(details.id, details.url)) return answer({ cancel: false });
  // What Send it let go and its site moves to another site goes there only on a Send it for it. A
  // move that asks for a page by GET sends nothing more.
  const moved = details.method !== "GET" && movedOff(details.id);
  if (!moved && (details.method !== "POST" || !loadsPage(details)))
    return weighOther(details, answer);
  const page = details.webContents;
  if (page === undefined) return answer({ cancel: true });
  // A form moved off counts no press, and leaves the notes kept for the page's next forms alone.
  const sender = moved ? undefined : senderOf(page, details);
  const pressed = sender !== undefined && mayPost(sender, Date.now());
  if (!moved && !refusedOpening(page, details) && pressed) return answer({ cancel: false });
  refusePost(sender ?? page);
  if (moved) waitsStill(page, Date.now());
  else pressTried(sender ?? page, Date.now(), details.url);
  refuse(page, details, answer);
}

// A site gets no permission, and its downloads go where its tab places them (ARCHITECTURE §4.5).
function lockSession(profile: Session): void {
  if (locked.has(profile)) return;
  locked.add(profile);
  profile.setPermissionRequestHandler((_page, _permission, answer) => answer(false));
  profile.setPermissionCheckHandler(() => false);
  profile.on("will-download", place);
  profile.webRequest.onBeforeRequest(weigh);
  sendHints(profile);
  followForms(profile);
}

const opens = (url: string): boolean => /^https?:/i.test(url) || url === "about:blank";

// A page that opens window after window gets no more tabs than this, as each costs memory (§4.1).
const MOST_TABS = 10;

/** Lets the person stop a page that opens box after box, which would keep them from the window. */
const stoppingBoxes = ({ noMoreBoxes }: TabOptions) => ({
  safeDialogs: true,
  safeDialogsMessage: noMoreBoxes(),
});

const isolatedView = (options: TabOptions) =>
  new WebContentsView({
    webPreferences: {
      ...stoppingBoxes(options),
      partition: PROFILE_PARTITION,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

/** The application's tabs: the agent's first, then those its pages opened. */
interface Tabs {
  readonly window: BrowserWindow;
  readonly options: TabOptions;
  readonly views: WebContentsView[];
  /** Only a failure before navigation needs a retry address. Otherwise Chromium knows it. */
  readonly failed: WeakMap<WebContents, { reason: string; retry?: URL }>;
  shown: number;
  bounds: Bounds | undefined;
  /** Reports the tabs' state once a turn, for the titles their pages set. */
  readonly titled: () => void;
}

const shownPage = (tabs: Tabs): WebContents | undefined => tabs.views[tabs.shown]?.webContents;

function stateOf(tabs: Tabs, page: WebContents): TabState {
  const failed = tabs.failed.get(page)?.reason;
  return {
    ...pageName(page),
    canGoBack: page.navigationHistory.canGoBack(),
    canGoForward: page.navigationHistory.canGoForward(),
    loading: !preparing(page) && page.isLoading(),
    ...(failed === undefined ? {} : { failed }),
    tabs: tabs.views.map((view) => ({ id: view.webContents.id, ...pageName(view.webContents) })),
    shown: tabs.shown,
    look: lookOf(page),
  };
}

/**
 * The view's page. A closing tab's view loses it as Chromium ends the tab's session, a turn or
 * more before the page says it is gone (probed on Electron 45.4.1), whatever Electron's types say.
 */
const pageOf = (view: WebContentsView): WebContents | undefined => view.webContents;
const pagesOf = (tabs: Tabs) => tabs.views.flatMap((view) => pageOf(view) ?? []);

function report(tabs: Tabs): void {
  // A view that lost its page is no tab any more. It is dropped, and the drop reports the rest.
  // The first is never dropped, so nothing is reported once it has lost its page.
  const closing = tabs.views.find((view) => pageOf(view) === undefined);
  if (closing !== undefined) {
    drop(tabs, closing);
    return;
  }
  const page = shownPage(tabs);
  if (page !== undefined) tabs.options.onState(stateOf(tabs, page));
}

/** Shows the tab on show at the bounds, and hides every other. */
function arrange(tabs: Tabs): void {
  const { bounds } = tabs;
  tabs.views.forEach((view, index) => {
    const visible = bounds !== undefined && index === tabs.shown;
    if (bounds !== undefined && visible) view.setBounds(bounds);
    view.setVisible(visible);
  });
}

/** Reports each change of `page` with the tabs' state, and its titles once a turn. */
function follow(tabs: Tabs, page: WebContents): void {
  const changed = () => report(tabs);
  page.on("did-start-navigation", (details) => {
    if (details.isMainFrame && !details.isSameDocument) tabs.failed.delete(page);
  });
  page.on("did-fail-load", (...failure) => {
    const [, code, description, , isMainFrame] = failure;
    if (isMainFrame && code !== ABORTED) tabs.failed.set(page, { reason: description });
    changed();
  });
  page.on("did-navigate", () => {
    pageLeft(page);
    changed();
  });
  page.on("did-navigate-in-page", changed);
  page.on("page-title-updated", tabs.titled);
  page.on("did-start-loading", changed);
  page.on("did-stop-loading", changed);
  followOpenings(page);
  followPages(page);
}

/** Drops a tab whose page closed, as one a page closes itself, and shows the first if it showed. */
function drop(tabs: Tabs, view: WebContentsView): void {
  const index = tabs.views.indexOf(view);
  if (index < 1) return;
  tabs.views.splice(index, 1);
  if (!tabs.window.isDestroyed()) tabs.window.contentView.removeChildView(view);
  if (tabs.shown === index) tabs.shown = 0;
  else if (tabs.shown > index) tabs.shown -= 1;
  arrange(tabs);
  report(tabs);
}

/**
 * Makes the page Chromium opened for a popup a tab after the others, on the same session, so
 * `window.opener` still reaches the page that opened it. It shows at once only to the person. It
 * `carries` the press that opened it, unless the guard refused the form it posts, which it holds.
 */
function adopt(
  tabs: Tabs,
  opener: WebContents | number,
  view: WebContentsView,
  carries: boolean,
): WebContents {
  view.setVisible(false);
  tabs.window.contentView.addChildView(view);
  tabs.views.push(view);
  const page = view.webContents;
  if (typeof opener === "number") tabOwners.bindSource(page.id, opener);
  else tabOwners.inheritChild(opener.id, page.id);
  const first = tabs.views[0]?.webContents;
  const unregisterChild =
    first && tabOwners.sourceOf(page.id) === undefined ? registerChildTab(first, page) : undefined;
  // A tab a page opens looks as the tab that opened it does.
  const parent = typeof opener === "number" ? first : opener;
  if (parent && lookOf(parent) !== "system") void setLook(page, lookOf(parent));
  lockPage(tabs, page);
  // The form the person sent to a new window is posted by the new page, on the press that opened it.
  if (carries && typeof opener !== "number") carryPress(opener, page);
  if (typeof opener !== "number") {
    pressCarried(opener, page);
    inheritHands(opener, page);
    inheritPage(opener, page);
  }
  page.once("destroyed", () => {
    unregisterChild?.();
    tabOwners.forget(page.id);
    drop(tabs, view);
  });
  if (typeof opener === "number" || tabs.options.personDrives()) tabs.shown = tabs.views.length - 1;
  arrange(tabs);
  report(tabs);
  return page;
}

/**
 * The tabs' calls for a look and for a picture. Each look reports the choice at once, as its
 * telling may wait for a renderer or fail.
 */
function lookCalls(tabs: Tabs): Pick<BrowserTab, "look" | "lookAll" | "picture"> {
  return {
    look: async (look) => {
      // A closing tab on show has no page to tell, and its look goes to no other tab.
      const shown = shownPage(tabs);
      const told = shown === undefined ? undefined : setLook(shown, look);
      report(tabs);
      await told;
    },
    lookAll: async (look) => {
      // A closing tab's view has no page to tell, and the report drops it.
      const told = pagesOf(tabs).map((one) => setLook(one, look));
      report(tabs);
      await Promise.all(told);
    },
    picture: async () => {
      // A closing tab on show has no page to draw, and no other tab's picture stands for it.
      const shown = shownPage(tabs);
      return shown === undefined ? undefined : pictureOf(shown);
    },
  };
}

/**
 * A page of the web opens as a tab of its own, never as a window of the app. A form posted to a
 * new window can carry an application, so with no press of the person's its tab opens with the
 * form held, as the owner chose on 2026-12-04, and the act in hand learns of the refusal (§4.4).
 */
function opened(tabs: Tabs, page: WebContents, details: HandlerDetails): WindowOpenHandlerResponse {
  if (!opens(details.url)) return { action: "deny" };
  const refused = details.postBody !== undefined && !mayPost(page, Date.now());
  // A post is counted before the tab limit, so an act whose post the limit refused hears of it too.
  if (refused) refusePost(page);
  // A form no line can show held opens nothing.
  if (refused && watchedBy(page) === undefined) return { action: "deny" };
  if (tabs.views.length >= MOST_TABS) return { action: "deny" };
  // A tab stays when the page that opened it moves to another site, as in a browser.
  return {
    action: "allow",
    outlivesOpener: true,
    // Electron gives a tab a page opens the locks of its opener's preferences, and not these.
    overrideBrowserWindowOptions: { webPreferences: stoppingBoxes(tabs.options) },
    createWindow: (options) => {
      const made = adopt(tabs, page, new WebContentsView(options), !refused);
      if (refused) refusedOpenings.set(made, unhashed(details.url));
      return made;
    },
  };
}

/** What every tab's page gets: its downloads' place, its new windows, the schemes it may open. */
function lockPage(tabs: Tabs, page: WebContents): void {
  placing.set(page, tabs.options.downloads);
  watchSent(page, tabs.options.forms);
  watchKeys(page);
  watchPresses(page, Date.now);
  followHands(page);
  // The agent uses the first tab alone, so another one on show is where the person looks.
  const first = () => tabs.views[0]?.webContents;
  const personsView = () => page !== first() && page === shownPage(tabs);
  const agentHas = () => !personsView() && tabs.options.agentHas(page.id);
  watchBoxes(
    page,
    () => boxIsPersons(page, agentHas),
    () => {
      const read = first();
      // The agent hears of the tabs of its own application alone.
      const same = read && tabOwners.ownerOf(read.id) === tabOwners.ownerOf(page.id);
      return same ? read : undefined;
    },
  );
  page.setWindowOpenHandler((details) => opened(tabs, page, details));
  page.on("will-frame-navigate", (details) => {
    if (!opens(details.url)) details.preventDefault();
    noteSender(page, details);
  });
  page.on("will-redirect", (details) => {
    if (!opens(details.url)) details.preventDefault();
  });
  follow(tabs, page);
}

async function openIn(tabs: Tabs, page: WebContents, address: URL | undefined): Promise<void> {
  // Reloading the temporary blank page would cancel the requested site.
  if (address === undefined && preparing(page)) return;
  personOpens(page, address?.href ?? page.getURL());
  byPerson(page);
  if (address === undefined) return page.reload();
  return openAddress(page, address, { window: tabs.window, limit: LOAD_LIMIT_MS }, (reason) => {
    if (reason) tabs.failed.set(page, { reason, retry: address });
    report(tabs);
  });
}

/** The person's Back or Forward in the browser bar. */
function goesBy(page: WebContents, by: -1 | 1): void {
  personMoves(page, by);
  byPerson(page);
}

/**
 * Makes the first tab, hidden, in the window. It reports each change of the tabs' state to
 * `onState`, the titles their pages set once a turn, and saves each file their pages download
 * where `downloads` places it.
 */
export function openTab(window: BrowserWindow, options: TabOptions): BrowserTab {
  // A session takes the app-wide user agent when it is made, so that one is set first.
  presentAsChrome(app, session.defaultSession, process.versions.chrome);
  lockSession(session.fromPartition(PROFILE_PARTITION));
  const first = isolatedView(options);
  first.setVisible(false);
  window.contentView.addChildView(first);
  const tabs: Tabs = {
    window,
    options,
    views: [first],
    failed: new WeakMap(),
    shown: 0,
    bounds: undefined,
    // One for every tab, so titles that several pages set in one turn send one state. The window
    // may have closed by the next turn, and then its tabs have nothing to tell.
    titled: onceATurn(() => {
      if (!tabs.window.isDestroyed()) report(tabs);
    }),
  };
  const page = first.webContents;
  page.once("destroyed", () => tabOwners.forget(page.id));
  lockPage(tabs, page);
  // The agent's reads know each frame on its way, and how a load failed, from the tab's first page on.
  frameWatchOf(page);
  failedLoadOf(page);
  const onShown = <T>(act: (shown: WebContents) => T) => {
    const shown = shownPage(tabs);
    return shown === undefined ? undefined : act(shown);
  };
  return {
    page,
    open: (address) => openIn(tabs, shownPage(tabs) ?? page, address),
    openSource: async (address, application) => {
      if (tabs.views.length >= MOST_TABS) return false;
      const child = adopt(tabs, application, isolatedView(options), false);
      await openIn(tabs, child, address);
      return true;
    },
    closeOtherSources: (application) => closeOtherSources(pagesOf(tabs), application),
    back: () => onShown((shown) => goesBy(shown, -1)),
    forward: () => onShown((shown) => goesBy(shown, 1)),
    reload: () => onShown((shown) => openIn(tabs, shown, tabs.failed.get(shown)?.retry)),
    place: (bounds) => {
      tabs.bounds = bounds;
      arrange(tabs);
    },
    show: (index) => {
      if (index < 0 || index >= tabs.views.length) return;
      tabs.shown = index;
      arrange(tabs);
      report(tabs);
    },
    close: (id) => {
      const children = tabs.views.slice(1).flatMap((view) => pageOf(view) ?? []);
      children.find((child) => child.id === id)?.close();
    },
    ...lookCalls(tabs),
  };
}
