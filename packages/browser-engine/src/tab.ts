// One browser tab: a native view inside the app's window, on the saved profile's session.
import {
  type BrowserWindow,
  type DownloadItem,
  type Event,
  type Session,
  session,
  type WebContents,
  WebContentsView,
} from "electron";

/** The saved profile's session, so sign-ins survive a restart (ARCHITECTURE §4.1). */
export const PROFILE_PARTITION = "persist:applycalm-profile-1";

/** What the page shows of the tab. */
export interface TabState {
  readonly address: string;
  readonly title: string;
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
  readonly loading: boolean;
  /** Chromium's description of why the last page did not open, such as ERR_NAME_NOT_RESOLVED. */
  readonly failed?: string;
}

/** Where the view sits in the window, in the window's own pixels. */
export interface Bounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface BrowserTab {
  /** The tab's page, which the agent reads through the relay (snapshot.ts). */
  readonly page: WebContents;
  readonly open: (address: URL) => void;
  readonly back: () => void;
  readonly forward: () => void;
  readonly reload: () => void;
  /** Shows the view at these bounds, or hides it when the page shows no browser. */
  readonly place: (bounds: Bounds | undefined) => void;
}

/** Where the tab saves a file a page downloads while it comes, and what follows once it ends. */
export interface DownloadPlace {
  /** A path of the download's own, outside every folder an upload may read. */
  readonly path: string;
  /** Called once the download ended, with whether the whole file came. */
  readonly ended: (completed: boolean) => void;
}

/** The place for a download that a page names `name`, or undefined to cancel it. */
export type PlaceDownload = (name: string) => DownloadPlace | undefined;

const locked = new WeakSet<Session>();
const placing = new WeakMap<WebContents, PlaceDownload>();

/**
 * Saves the download `item` of `from` where its tab places it (ARCHITECTURE §4.5). Any other
 * download is cancelled, so no Save dialog opens. A placement that throws cancels it too.
 */
function place(event: Event, item: DownloadItem, from: WebContents): void {
  let placed: DownloadPlace | undefined;
  try {
    placed = placing.get(from)?.(item.getFilename());
  } finally {
    if (placed === undefined) event.preventDefault();
  }
  if (placed === undefined) return;
  const { ended } = placed;
  item.setSavePath(placed.path);
  item.once("done", (_done, state) => ended(state === "completed"));
}

// A site gets no permission, and its downloads go where its tab places them (ARCHITECTURE §4.5).
function lockSession(profile: Session): void {
  if (locked.has(profile)) return;
  locked.add(profile);
  profile.setPermissionRequestHandler((_page, _permission, answer) => answer(false));
  profile.setPermissionCheckHandler(() => false);
  profile.on("will-download", place);
}

const opens = (url: string): boolean => /^https?:/i.test(url) || url === "about:blank";

function stateOf(page: WebContents, failed: string | undefined): TabState {
  return {
    address: page.getURL(),
    title: page.getTitle(),
    canGoBack: page.navigationHistory.canGoBack(),
    canGoForward: page.navigationHistory.canGoForward(),
    loading: page.isLoading(),
    ...(failed === undefined ? {} : { failed }),
  };
}

// Chromium gives -3, ERR_ABORTED, when a newer navigation replaces one, which is no failure.
const ABORTED = -3;

/** Reports each change of the page to `onState`, and returns the way to report it once more. */
function follow(page: WebContents, onState: (state: TabState) => void): () => void {
  let failed: string | undefined;
  const report = () => onState(stateOf(page, failed));
  page.on("did-start-navigation", (details) => {
    if (details.isMainFrame && !details.isSameDocument) failed = undefined;
  });
  page.on("did-fail-load", (...failure) => {
    const [, code, description, , isMainFrame] = failure;
    if (isMainFrame && code !== ABORTED) failed = description;
    report();
  });
  page.on("did-navigate", report);
  page.on("did-navigate-in-page", report);
  page.on("page-title-updated", report);
  page.on("did-start-loading", report);
  page.on("did-stop-loading", report);
  return report;
}

/**
 * Makes the tab, hidden, in the window. It reports each change of its state to `onState`, and
 * saves each file its pages download where `downloads` places it.
 */
export function openTab(
  window: BrowserWindow,
  onState: (state: TabState) => void,
  downloads: PlaceDownload,
): BrowserTab {
  lockSession(session.fromPartition(PROFILE_PARTITION));
  const view = new WebContentsView({
    webPreferences: {
      partition: PROFILE_PARTITION,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  view.setVisible(false);
  window.contentView.addChildView(view);
  const page = view.webContents;
  placing.set(page, downloads);
  // Popups wait for the managed child tabs of ARCHITECTURE §4.1.
  page.setWindowOpenHandler(() => ({ action: "deny" }));
  page.on("will-frame-navigate", (details) => {
    if (!opens(details.url)) details.preventDefault();
  });
  page.on("will-redirect", (details) => {
    if (!opens(details.url)) details.preventDefault();
  });
  const report = follow(page, onState);
  return {
    page,
    open: (address) => {
      // Why a page did not open reaches the page as the state's `failed`, from did-fail-load.
      page.loadURL(address.href).catch(report);
    },
    back: () => page.navigationHistory.goBack(),
    forward: () => page.navigationHistory.goForward(),
    reload: () => page.reload(),
    place: (bounds) => {
      if (bounds !== undefined) view.setBounds(bounds);
      view.setVisible(bounds !== undefined);
    },
  };
}
