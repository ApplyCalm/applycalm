// The application's browser tabs: native views inside the app's window, on the session of one
// browser profile. The first is the tab the agent uses. A popup or new window of a page opens as a tab
// after it (ARCHITECTURE §4.5).
import {
  app,
  type BrowserWindow,
  type HandlerDetails,
  type OnBeforeRequestListenerDetails,
  type Rectangle,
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
import { partitionOf } from "./browser-profiles.ts";
import { presentAsChrome, sendHints } from "./chrome-agent.ts";
import { leaveCalls, registerChildTab, type Stays } from "./child-tabs.ts";
import { crashedAddress, crashMark, followCrash } from "./crashed.ts";
import { place, type PlaceDownload, placing } from "./downloads.ts";
import { type Look, lookOf, setLook } from "./look.ts";
import { failedLoadOf } from "./failed-load.ts";
import { openAddress, pageName, preparing } from "./first-page.ts";
import { LOAD_LIMIT_MS } from "./navigate.ts";
import { frameWatchOf } from "./frames.ts";
import { onceATurn } from "./once-a-turn.ts";
import {
  type Answer,
  type FormWatch,
  followForms,
  forAnother,
  loadsPage,
  movedOff,
  passes,
} from "./held.ts";
import { followOpenings, personMoves, personOpens } from "./opening.ts";
import { ABORTED, followPages, inheritPage } from "./page-owners.ts";
import { followStarted, visitOf } from "./page-started.ts";
import { refusePost } from "./posts.ts";
import { FIRST_PROFILE } from "./profile-id.ts";
import { mayPost, type MenuOnly, watchPresses } from "./presses.ts";
import { giveKeys, keepKeys, keepMouse, type KeyOptions, type KeyTab } from "./tab-keys.ts";
import { watchKeys } from "./keys.ts";
import { followForPhone } from "./remote-frames.ts";
import { carrySend, type SendWatch } from "./send-watch.ts";
import { sendersOf, unhashed } from "./senders.ts";
import { holdsOnFailure, letFormGo, refuse, watchedBy, watchSent, weighOther } from "./sent.ts";
import { isolatedView, openedBy, type SiteTabOptions } from "./site-tab.ts";
import { afterClosed, type ClosableTabs, closePage, isEmptied, openedFrom } from "./tab-close.ts";
import { lookCalls, shownPage, type TabLooks } from "./tab-looks.ts";
import { tabOwners } from "./tab-owners.ts";
import { isFull, opensNone, roomOf } from "./tab-room.ts";
import type { PhoneSize } from "./tab-size.ts";
import { arrange, closeAll, pageOf, startsAsFirst, viewCalls } from "./tab-views.ts";

/** One of the application's tabs, as the tab strip names it. */
export interface TabName {
  /** The tab's own page, which stays its page wherever the tab stands in the strip. */
  readonly id: number;
  readonly title: string;
  readonly address: string;
  /** Which page it shows, by how many it showed, so a yes about one counts for no later one. */
  readonly visit: number;
  /** Set while a page is on its way there, on show or not. */
  readonly loading?: true;
  /** Set while the last page asked for there did not open, on show or not. */
  readonly failed?: true;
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
  /** Set while the page's process has ended, so the tab shows nothing until it loads again. */
  readonly crashed?: true;
  /** Every tab, the agent's first, then those its pages opened, in the order they opened. */
  readonly tabs: readonly TabName[];
  /** The tab on show, by its place in `tabs`. */
  readonly shown: number;
  /** The look of the tab on show: the app's own appearance, or Light or Dark for this tab. */
  readonly look: Look;
  /** Set while the first tab waits empty for its next page, as the person closed the one it had. */
  readonly emptied?: true;
  /** Set while no more tabs fit. */
  readonly full?: true;
  /** How often a press of the person's in these tabs opened nothing, as no more fit. Absent: never. */
  readonly turnedAway?: number;
}

/** Where the view sits in the window, in the window's own pixels. */
export type Bounds = Readonly<Rectangle>;

export interface BrowserTab extends KeyTab, TabLooks {
  /** The first tab's page, which the agent reads through the relay (snapshot.ts). */
  readonly page: WebContents;
  /** The browser profile whose sign-ins every one of these tabs has. */
  readonly profile: string;
  /** Closes every tab, the first one too. Nothing may use them after. */
  readonly discard: () => void;
  /** Opens `address` in the tab on show, as back, forward and reload act on it. */
  readonly open: (address: URL) => Promise<void>;
  /** Opens `address` beside the first tab, as for the page `asked` of an application's site card. */
  readonly openSource: (address: URL, application?: number, asked?: string) => Promise<boolean>;
  /** Opens an empty tab of the person's own and shows it, or gives false with too many open. */
  readonly openNew: () => boolean;
  /** Closes the pages to look at of another application than `application`, but one that `stays`. */
  readonly closeOtherSources: (application: number | undefined, stays?: Stays) => void;
  /**
   * Closes the person's own tabs of another application and the windows its pages opened, as these
   * tabs pass to `application`.
   */
  readonly closeOtherOwn: (application: number | undefined) => void;
  /** Closes those of the applications that left work, but `open`, whose minute no more `runs`. */
  readonly closeOver: (open: number | undefined, runs: Stays) => void;
  /** Whether a phone holds one of these tabs, or a form is on its way from one. */
  readonly held: () => boolean;
  readonly back: () => void;
  readonly forward: () => void;
  readonly reload: () => void | Promise<void>;
  /** Shows the tab on show at these bounds, or hides every tab when the page shows no browser. */
  readonly place: (bounds: Bounds | undefined) => void;
  /** Shows the tab at `index` of the state's `tabs`. */
  readonly show: (index: number) => void;
  /** Gives the tab of the page `id` the size of the phone that holds it, or its own size back. */
  readonly sizeFor: (id: number, phone: PhoneSize | undefined) => void;
  /** Closes the page `id` with its tab. The first tab stays, empty, for the agent. */
  readonly close: (id: number, over?: AbortSignal) => Promise<void>;
}

export interface TabOptions extends KeyOptions, SiteTabOptions {
  /** The browser profile the tabs are in for as long as they are open, or the first. */
  readonly profile?: string;
  /** Called with the tabs' state after each change. The titles set while one waits share it. */
  readonly onState: (state: TabState, shown: WebContents) => void;
  /** Where a file that a page of any of the tabs downloads is saved. */
  readonly downloads: PlaceDownload;
  /** Whether the person drives the tabs, so a tab a page opens shows at once. */
  readonly personDrives: () => boolean;
  /**
   * Whether a turn at work has its tools on the pages of tab `tabId`'s application, and the tab is
   * not the person's, so a box a page opens there is the agent's (ARCHITECTURE §4.3).
   */
  readonly agentHas: (tabId: number) => boolean;
  /** Which presses are the app menu's alone, and so count for no form a page sends. */
  readonly menuOnly?: MenuOnly;
  /** Which of these are no use of the page either, so a box it opens stays whose it was. */
  readonly noUse?: MenuOnly;
  /** Called once the page of tab `tabId` crashed. */
  readonly onCrash?: (tabId: number) => void;
  /** Who shows a form the guard refused, held for the person's Send it (ARCHITECTURE §4.4). */
  readonly forms: FormWatch;
  /** Who hears how a form the person sent themselves ended (send-watch.ts). */
  readonly sends?: SendWatch;
}

const locked = new WeakSet<Session>();

// The page each form comes from, which may be another tab's.
const senders = sendersOf<WebContents>();

/** Notes which tab's page starts the navigation of `details` in `page`, if its frame still stands. */
function noteSender(page: WebContents, details: WebContentsWillFrameNavigateEventParams): void {
  const from = details.initiator ? contents.fromFrame(details.initiator) : undefined;
  senders.note(page, details, from);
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
  const sender = moved ? undefined : senders.of(page, details);
  const pressed =
    sender !== undefined && mayPost(sender, Date.now()) && !forAnother(sender, details.url);
  if (!moved && !refusedOpening(page, details) && pressed)
    return letFormGo(page, details, answer, sender);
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
  profile.webRequest.onBeforeRequest(holdsOnFailure(weigh, refuse));
  sendHints(profile);
  followForms(profile);
}

/**
 * The session of the browser profile `profile`. No other code makes one, so each profile has every
 * lock the first has, and one added later.
 */
export function sessionOf(profile: string): Session {
  // A session takes the app-wide user agent when it is made, so that one is set first.
  presentAsChrome(app, session.defaultSession, process.versions.chrome);
  const own = session.fromPartition(partitionOf(profile));
  lockSession(own);
  return own;
}

const opens = (url: string): boolean => /^https?:/i.test(url) || url === "about:blank";

/** The application's tabs: the agent's first, then those its pages opened. */
interface Tabs extends ClosableTabs {
  readonly window: BrowserWindow;
  readonly options: TabOptions;
  readonly views: WebContentsView[];
  /** Only a failure before navigation needs a retry address. Otherwise Chromium knows it. */
  readonly failed: WeakMap<WebContents, { reason: string; retry?: URL }>;
  bounds: Bounds | undefined;
  /** Reports the tabs' state once a turn, for the titles their pages set. */
  readonly titled: () => void;
}

function stateOf(tabs: Tabs, page: WebContents): TabState {
  const failed = tabs.failed.get(page)?.reason;
  const loading = !preparing(page) && page.isLoading();
  return {
    ...pageName(page),
    canGoBack: page.navigationHistory.canGoBack(),
    canGoForward: page.navigationHistory.canGoForward(),
    loading,
    ...(failed === undefined ? {} : { failed }),
    ...crashMark(page, loading),
    tabs: tabs.views.map(({ webContents: one }) => ({
      id: one.id,
      ...pageName(one),
      visit: visitOf(one),
      ...(preparing(one) || one.isLoading() ? { loading: true } : {}),
      ...(tabs.failed.has(one) ? { failed: true } : {}),
    })),
    shown: tabs.shown,
    look: lookOf(page),
    ...(isEmptied(tabs) ? { emptied: true } : {}),
    ...roomOf(tabs),
  };
}

function report(tabs: Tabs): void {
  // A view that lost its page is no tab any more. It is dropped, and the drop reports the rest.
  // The first is never dropped, so nothing is reported once it has lost its page.
  const closing = tabs.views.find((view) => pageOf(view) === undefined);
  if (closing !== undefined) {
    drop(tabs, closing);
    return;
  }
  const page = shownPage(tabs);
  if (page !== undefined) tabs.options.onState(stateOf(tabs, page), page);
}

/** Reports each change of `page` with the tabs' state, and its titles once a turn. */
function follow(tabs: Tabs, page: WebContents): void {
  const changed = () => report(tabs);
  // Before what reports, so the state names the page on show.
  followStarted(page);
  page.on("did-start-navigation", (details) => {
    if (!details.isMainFrame || details.isSameDocument) return;
    tabs.failed.delete(page);
    if (page === tabs.views[0]?.webContents && details.url !== "about:blank") tabs.closed = false;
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
  followCrash(page, changed, tabs.options.onCrash);
  followOpenings(page);
  followPages(page);
}

/** Drops a tab whose page closed, as one a page closes itself, and shows another if it showed. */
function drop(tabs: Tabs, view: WebContentsView): void {
  const index = tabs.views.indexOf(view);
  if (index < 1) return;
  tabs.views.splice(index, 1);
  if (!tabs.window.isDestroyed()) tabs.window.contentView.removeChildView(view);
  if (tabs.shown === index) tabs.shown = afterClosed(tabs, view, index);
  else if (tabs.shown > index) tabs.shown -= 1;
  arrange(tabs);
  report(tabs);
}

/**
 * Makes the page Chromium opened for a popup a tab after the others, on the same session, so
 * `window.opener` still reaches the page that opened it. It shows at once only to the person, as one
 * opened from a tab beside the agent's while they look at it does. It `carries` the press that
 * opened it, unless the guard refused the form it posts, which it holds. One the person opened
 * `beside` the first page has no opener to take anything from, and is their own.
 */
function adopt(
  tabs: Tabs,
  from: WebContents | number | { readonly beside: WebContents },
  view: WebContentsView,
  carries: boolean,
): WebContents {
  view.setVisible(false);
  tabs.window.contentView.addChildView(view);
  startsAsFirst(tabs, view);
  tabs.views.push(view);
  const page = view.webContents;
  const opener = typeof from === "object" && "beside" in from ? from.beside : from;
  if (typeof opener === "number") tabOwners.bindSource(page.id, opener);
  else tabOwners.inheritChild(opener.id, page.id);
  if (typeof opener !== "number" && opener !== from) tabOwners.markOwn(page.id);
  const first = tabs.views[0]?.webContents;
  // The agent hears of the tabs its own pages opened alone.
  const apart = tabOwners.sourceOf(page.id) !== undefined || tabOwners.isOwn(page.id);
  const unregisterChild = first && !apart ? registerChildTab(first, page) : undefined;
  // A tab a page opens looks as the tab that opened it does.
  const parent = typeof opener === "number" ? first : opener;
  if (parent && lookOf(parent) !== "system") void setLook(page, lookOf(parent));
  lockPage(tabs, page);
  if (typeof opener !== "number") inheritPage(opener, page);
  if (typeof opener !== "number" && opener === from) {
    // The form the person sent to a new window is posted by the new page, on their press.
    carrySend(opener, page, carries);
    pressCarried(opener, page);
    inheritHands(opener, page);
    openedFrom(view, opener);
  }
  page.once("destroyed", () => {
    unregisterChild?.();
    tabOwners.forget(page.id);
    drop(tabs, view);
  });
  const beside = tabs.shown > 0 && shownPage(tabs) === opener;
  if (typeof opener === "number" || beside || tabs.options.personDrives())
    tabs.shown = tabs.views.length - 1;
  arrange(tabs);
  report(tabs);
  return page;
}

/**
 * Opens a tab the person asked for by themselves, in the view `make` gives. It has the first tab's
 * application, profile and locks, and is none of the agent's. No page opened it, so it takes over no
 * press, no form and no site card.
 */
function openNew(tabs: Tabs, make: () => WebContentsView): boolean {
  const first = tabs.views[0]?.webContents;
  if (isFull(tabs) || first === undefined) return false;
  const page = adopt(tabs, { beside: first }, make(), false);
  tabOwners.movesOn(page.id);
  byPerson(page);
  viewCalls(tabs, () => report(tabs)).show(tabs.views.length - 1);
  return true;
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
  // Without a tab nothing keeps a refused form for the person, so it gets one past the limit.
  if (isFull(tabs, refused)) return opensNone(tabs, page, () => report(tabs));
  // A tab stays when the page that opened it moves to another site, as in a browser.
  return {
    action: "allow",
    outlivesOpener: true,
    overrideBrowserWindowOptions: openedBy(tabs.options),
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
  watchKeys(page);
  // Before anything hears the person's presses, as one the app takes is none of the page's.
  keepKeys(page, tabs.options.takesKey);
  keepMouse(page, tabs);
  watchSent(page, tabs.options.forms, tabs.options.sends, tabs.options.noUse);
  watchPresses(page, Date.now, tabs.options.menuOnly);
  followForPhone(page);
  followHands(page, tabs.options.noUse);
  // The agent uses the first tab alone, so another one on show is where the person looks.
  const first = () => tabs.views[0]?.webContents;
  const personsView = () => page !== first() && page === shownPage(tabs);
  const agentHas = () => !personsView() && tabs.options.agentHas(page.id);
  watchBoxes(
    page,
    () => boxIsPersons(page, agentHas),
    () => {
      const read = first();
      // The agent hears of the tabs of its own application alone, and of none of the person's own.
      const same =
        read &&
        !tabOwners.isOwn(page.id) &&
        tabOwners.ownerOf(read.id) === tabOwners.ownerOf(page.id);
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
 * Makes the first tab, hidden, in the window, in the browser profile `options` names. It reports
 * each change of the tabs' state to `onState`, the titles their pages set once a turn, and saves
 * each file their pages download where `downloads` places it.
 */
export function openTab(window: BrowserWindow, options: TabOptions): BrowserTab {
  const { profile = FIRST_PROFILE } = options;
  const own = sessionOf(profile);
  const first = isolatedView(options, own);
  first.setVisible(false);
  window.contentView.addChildView(first);
  const tabs: Tabs = {
    window,
    options,
    views: [first],
    failed: new WeakMap(),
    shown: 0,
    closed: false,
    bounds: undefined,
    sized: undefined,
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
    profile,
    discard: () => closeAll(window, tabs.views),
    open: (address) => openIn(tabs, shownPage(tabs) ?? page, address),
    openSource: async (address, application, asked) => {
      if (isFull(tabs)) return false;
      const child = adopt(tabs, application ?? page, isolatedView(options, own), false);
      if (application && asked) tabOwners.markAsked(child.id, { application, address: asked });
      return openIn(tabs, child, address).then(() => true);
    },
    openNew: () => openNew(tabs, () => isolatedView(options, own)),
    ...leaveCalls(tabs, () => report(tabs)),
    back: () => onShown((shown) => goesBy(shown, -1)),
    forward: () => onShown((shown) => goesBy(shown, 1)),
    reload: () =>
      onShown((shown) =>
        openIn(tabs, shown, tabs.failed.get(shown)?.retry ?? crashedAddress(shown)),
      ),
    focus: () => tabs.bounds !== undefined && onShown((shown) => giveKeys(window, shown)) === true,
    close: (id, over) => closePage(tabs, id, () => report(tabs), over),
    ...viewCalls(tabs, () => report(tabs)),
    ...lookCalls(tabs, () => report(tabs)),
  };
}
