// What tab-host.ts runs for tab-look-all.e2e.ts: three tabs of a dark app, in a window that never
// shows, as the look Settings gives every tab reaches them: with no tab on show, over a tab's own
// look, and as a tab closes.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { type Look, lookOf, setLook } from "@applycalm/browser-engine/look";
import { navigateTab, navigateWithin } from "@applycalm/browser-engine/navigate";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { type BrowserTab, openTab } from "@applycalm/browser-engine/tab";
import { app, BrowserWindow, nativeTheme, type WebContents, webContents } from "electron";
import { darkIn, lightIn, turn } from "./tab-look.ts";
import { HIDDEN, NO_LINE, prefersDark, type Run, SIZE } from "./tab-scheme.ts";

/** The tab a page of `first` opens beside the pages `known`, once its own page has loaded. */
async function another(first: WebContents, known: readonly WebContents[]): Promise<WebContents> {
  await first.executeJavaScript("window.open(location.href) !== null", true);
  const child = webContents.getAllWebContents().find((page) => !known.includes(page));
  if (child === undefined) throw new Error("The page opened no tab");
  const settled = async (): Promise<void> => {
    if (!child.isLoading() && child.getURL() === first.getURL()) return;
    await once(child, "did-stop-loading");
    return settled();
  };
  await settled();
  return child;
}

/**
 * Waits until each page is told the scheme `dark` names for it, then reads each page's look,
 * what it is told, and whether the look holds its debugger.
 */
async function read(pages: readonly WebContents[], dark: readonly boolean[]) {
  await Promise.all(pages.map((page, index) => (dark[index] === true ? darkIn : lightIn)(page)));
  return {
    looks: pages.map(lookOf),
    dark: await Promise.all(pages.map(prefersDark)),
    held: pages.map((page) => page.debugger.isAttached()),
  };
}

/**
 * What may be asked of the tabs as Chromium ends the session of the closing tab on show, the
 * third: its close again, a picture of it, a look for it, and a look for every tab. Says whether
 * the look for it left the first tab's look alone, and whether a picture came.
 */
async function askedAtEnd(tab: BrowserTab, last: Look, id: number) {
  void tab.close(id);
  const picture = tab.picture();
  const before = lookOf(tab.page);
  const own = tab.look(before === "dark" ? "light" : "dark");
  const kept = lookOf(tab.page) === before;
  await Promise.all([own, tab.lookAll(last)]);
  return { kept, pictured: (await picture) !== undefined };
}

/** What is asked as Chromium ends the session of a closing tab the look holds. */
type AtEnd<T> = (tab: BrowserTab, last: Look, id: number) => Promise<T>;

/**
 * The third tab, `child`, closes on show, and every tab is given each of `looks` in turn: as it
 * closes, while its page is still there, and in the two turns after, when it is gone. A tab the
 * look holds is asked `ask` as Chromium ends its session: its view has lost its page then, and
 * the page has not yet said it is gone. The host fails on a promise nobody handles, so a call
 * that reached for the closing tab ends the run.
 */
async function closedWhileAllTold<T>(
  tab: BrowserTab,
  child: WebContents,
  looks: readonly Look[],
  ask: AtEnd<T>,
) {
  tab.show(2);
  const { id } = child;
  const gone = once(child, "destroyed");
  const tellings: Promise<void>[] = [];
  const last = looks.at(-1) ?? "system";
  const atEnd = child.debugger.isAttached()
    ? once(child.debugger, "detach").then(() => ask(tab, last, id))
    : undefined;
  child.close();
  for (const look of looks) {
    tellings.push(tab.lookAll(look));
    await turn();
  }
  const [asked] = await Promise.all([atEnd, gone, ...tellings]);
  await turn();
  await turn();
  return asked;
}

async function firstPage(window: BrowserWindow, address: string) {
  const addresses = new Set<string>();
  let ready = false;
  let loadingBeforeReady = false;
  const tab = openTab(window, {
    onState: (state) => {
      if (!ready && state.loading) loadingBeforeReady = true;
      addresses.add(state.address);
      for (const name of state.tabs) addresses.add(name.address);
    },
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  let readyAtStart = false;
  const destinations: string[] = [];
  const told = setLook(tab.page, "light").then(() => {
    ready = true;
    return ready;
  });
  tab.page.on("did-start-navigation", (details) => {
    if (details.url.startsWith("http:")) destinations.push(details.url);
    if (details.url === address) readyAtStart = ready;
  });
  const loaded = new Promise<void>((resolve) => {
    const finished = () => {
      if (tab.page.getURL() !== address) return;
      tab.page.off("did-finish-load", finished);
      resolve();
    };
    tab.page.on("did-finish-load", finished);
  });
  // The person replaces the first address while Electron is still preparing the tab.
  await Promise.all([tab.open(new URL("/never", address)), tab.open(new URL(address))]);
  await loaded;
  await told;
  const history = tab.page.navigationHistory.getAllEntries().map((entry) => entry.url);
  const schemes: unknown = await tab.page.executeJavaScript(
    'document.getElementById("told").textContent',
  );
  // A BrowserWindow leaves its WebContentsView alive. The popup test finds new pages by exclusion.
  const gone = once(tab.page, "destroyed");
  tab.page.close();
  await gone;
  return {
    readyAtStart,
    destinations,
    loadingBeforeReady,
    schemes,
    history,
    addresses: [...addresses].filter(Boolean),
  };
}

async function interruptedStart(window: BrowserWindow, address: string) {
  const reports = new Set<string>();
  const fileEvent = Promise.withResolvers<string>();
  const tab = openTab(window, {
    onState: (state) => reports.add(state.address),
    downloads: ({ name }) => {
      fileEvent.resolve(name);
      return undefined;
    },
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  const reader = pageReaderFor(tab.page);
  const target = { kind: "job-link" } as const;
  const destinations: string[] = [];
  tab.page.on("did-start-navigation", (details) => {
    if (details.url.startsWith("http:")) destinations.push(details.url);
  });
  try {
    void setLook(tab.page, "light");
    const never = new URL("/never", address).href;
    const expired = await navigateWithin(0)(tab.page, reader, never, target);
    const file = new URL("/cv.pdf", address).href;
    // Electron can stop loading before it announces the download (Next 53).
    await navigateTab(tab.page, reader, file, target);
    const download = await fileEvent.promise;
    const empty = await reader.snapshot();
    await navigateTab(tab.page, reader, address, target);
    const back = tab.page.navigationHistory.canGoBack();
    const schemes: unknown = await tab.page.executeJavaScript(
      'document.getElementById("told").textContent',
    );
    return {
      expired,
      download,
      empty,
      destinations,
      back,
      schemes,
      reports: [...reports].filter(Boolean),
    };
  } finally {
    await reader.close();
  }
}

async function afterCrash(address: string) {
  const file = Promise.withResolvers<string>();
  const tab = openTab(new BrowserWindow(HIDDEN), {
    onState: () => undefined,
    downloads: ({ name }) => {
      file.resolve(name);
      return undefined;
    },
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  void setLook(tab.page, "light");
  await tab.open(new URL("/cv.pdf", address));
  await file.promise;
  const gone = once(tab.page, "render-process-gone");
  tab.page.forcefullyCrashRenderer();
  await gone;
  const reader = pageReaderFor(tab.page);
  try {
    const result = await navigateWithin(3000)(tab.page, reader, address, { kind: "job-link" });
    if (!("opened" in result)) return result;
    const schemes: unknown = await tab.page.executeJavaScript(
      'document.getElementById("told").textContent',
    );
    return { schemes, back: tab.page.navigationHistory.canGoBack() };
  } finally {
    await reader.close();
  }
}

async function detachedDuringStart(address: string) {
  const file = Promise.withResolvers<void>();
  let failure: string | undefined;
  const tab = openTab(new BrowserWindow(HIDDEN), {
    onState: (state) => {
      failure = state.failed;
    },
    downloads: () => {
      file.resolve();
      return undefined;
    },
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  // A download leaves the initial document ready, so only the colour needs confirmation.
  const told = setLook(tab.page, "light");
  await tab.open(new URL("/cv.pdf", address));
  await Promise.all([file.promise, told]);
  const started: string[] = [];
  tab.page.on("did-start-navigation", (details) => {
    if (details.isMainFrame) started.push(details.url);
  });
  const opening = tab.open(new URL(address));
  // Let startup send the command, then detach before the renderer can reply.
  await Promise.resolve();
  tab.page.debugger.detach();
  await opening;
  const beforeReload = { failure, started: [...started] };
  if (started.length > 0) return { beforeReload };
  const loaded = once(tab.page, "did-finish-load", { signal: AbortSignal.timeout(5000) });
  await tab.reload();
  await loaded;
  const schemes: unknown = await tab.page.executeJavaScript(
    'document.getElementById("told")?.textContent',
  );
  return { beforeReload, started, schemes, back: tab.page.navigationHistory.canGoBack() };
}

async function searchResult(address: string, action: "open" | "close" | "reload") {
  const reports = new Set<string>();
  const loaded = Promise.withResolvers<WebContents | string>();
  const window = new BrowserWindow(HIDDEN);
  const tab = openTab(window, {
    onState: (state) => {
      if (state.shown !== 1) return;
      reports.add(state.address);
      if (state.failed) loaded.resolve(state.failed);
    },
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  await tab.page.loadURL(address);
  await tab.look("light");
  let readyAtStart = false;
  const started: string[] = [];
  app.once("web-contents-created", (_event, source) => {
    source.once("destroyed", () => loaded.resolve("Search tab closed"));
    // Only a running renderer can acknowledge the inherited look before the site starts.
    let ready = false;
    source.once("dom-ready", () => {
      ready = true;
      if (action === "close") window.destroy();
    });
    source.on("did-start-navigation", (details) => {
      if (details.url.startsWith("http:")) started.push(details.url);
      if (details.url === address) readyAtStart = ready;
    });
    source.on("did-finish-load", () => {
      if (source.getURL() === address) loaded.resolve(source);
    });
  });
  const opening = tab.openSource(new URL(address), 1);
  if (action === "reload") {
    // A click can already be on its way when the pane disables Reload for the empty tab.
    await Promise.resolve();
    await tab.reload();
  }
  if (!(await opening)) throw new Error("Could not open the search result");
  if (action === "close") return { closed: window.isDestroyed(), started };
  AbortSignal.timeout(5000).addEventListener("abort", () =>
    loaded.resolve("Search result timed out"),
  );
  const source = await loaded.promise;
  if (typeof source === "string") return { failure: source };
  const schemes: unknown = await source.executeJavaScript(
    'document.getElementById("told").textContent',
  );
  return {
    readyAtStart,
    schemes,
    back: source.navigationHistory.canGoBack(),
    reports: [...reports].filter(Boolean),
  };
}

async function reloadFailed() {
  const tab = openTab(new BrowserWindow(HIDDEN), {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  const started: string[] = [];
  tab.page.on("did-start-navigation", (details) => {
    if (details.isMainFrame) started.push(details.url);
  });
  void setLook(tab.page, "light");
  const failed = once(tab.page, "did-fail-load");
  await tab.open(new URL("http://127.0.0.1:9/"));
  await failed;
  const next = once(tab.page, "did-start-navigation", { signal: AbortSignal.timeout(5000) });
  await tab.reload();
  await next;
  return started.at(-1);
}

export async function lookOfEveryTab({ page, result }: Run): Promise<void> {
  // The app gives Electron its own appearance as the theme (main.ts).
  nativeTheme.themeSource = "dark";
  const window = new BrowserWindow(HIDDEN);
  const other = new BrowserWindow(HIDDEN);
  const first = await firstPage(other, page);
  other.destroy();
  // The look the tabs last reported, which the More menu marks.
  let marked = "";
  const tab = openTab(window, {
    onState: (state) => {
      marked = state.look;
    },
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  const place = { x: 0, y: 0, ...SIZE };
  tab.place(place);
  await tab.page.loadURL(page);
  const second = await another(tab.page, [window.webContents, tab.page]);
  const third = await another(tab.page, [window.webContents, tab.page, second]);
  const pages = [tab.page, second, third];
  const seen = async (dark: readonly boolean[]) => ({ ...(await read(pages, dark)), marked });
  // Settings is on show as its choice changes, so the browser is placed nowhere and no tab shows.
  tab.place(undefined);
  await tab.lookAll("light");
  const unplaced = await seen([false, false, false]);
  tab.place(place);
  // The second tab is given a look of its own, as the More menu gives one, and Settings changes.
  tab.show(1);
  await tab.look("dark");
  const own = await seen([false, true, false]);
  await tab.lookAll("system");
  const followed = await seen([true, true, true]);
  await tab.look("light");
  const ownAgain = await seen([true, false, true]);
  await tab.lookAll("dark");
  const over = await seen([true, true, true]);
  // A tab the look holds closes as every tab is told, and then a tab on System does.
  const atEnd = await closedWhileAllTold(tab, third, ["light", "dark", "light"], askedAtEnd);
  const closedHeld = await read([tab.page, second], [false, false]);
  await tab.lookAll("system");
  const fourth = await another(tab.page, [window.webContents, tab.page, second]);
  await closedWhileAllTold(tab, fourth, ["light", "dark", "light"], askedAtEnd);
  const closedFree = await read([tab.page, second], [false, false]);
  // A tab the look holds closes again, and the look for every tab is the first thing asked as
  // its session ends, while its view is still among the tabs with no page.
  await tab.lookAll("dark");
  const fifth = await another(tab.page, [window.webContents, tab.page, second]);
  await closedWhileAllTold(tab, fifth, ["light"], (tabs, last) => tabs.lookAll(last));
  const closedAsTold = await read([tab.page, second], [false, false]);
  const closing = { closedHeld, closedFree, closedAsTold, atEnd };
  const interrupted = await interruptedStart(new BrowserWindow(HIDDEN), page);
  const reloaded = await reloadFailed();
  const recovered = await afterCrash(page);
  const detached = await detachedDuringStart(page);
  const source = await searchResult(page, "open");
  const closedSource = await searchResult(page, "close");
  const reloadedSource = await searchResult(page, "reload");
  writeFileSync(
    result,
    `${JSON.stringify({ first, interrupted, reloaded, recovered, detached, source, closedSource, reloadedSource, unplaced, own, followed, ownAgain, over, closing })}\n`,
  );
}
