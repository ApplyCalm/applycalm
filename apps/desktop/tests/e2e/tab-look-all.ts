// What tab-host.ts runs for tab-look-all.e2e.ts: three tabs of a dark app, in a window that never
// shows, as the look Settings gives every tab reaches them: with no tab on show, over a tab's own
// look, and as a tab closes.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { type Look, lookOf } from "@applycalm/browser-engine/look";
import { type BrowserTab, openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow, nativeTheme, type WebContents, webContents } from "electron";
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
 * The tab `child` closes, and every tab is given each of `looks` in turn: as it closes, a turn
 * later and a turn after that, when Chromium has ended a held tab's session and the tab is not
 * yet gone. The host fails on a promise nobody handles, so a telling a closing tab refused ends
 * the run.
 */
async function closedWhileAllTold(tab: BrowserTab, child: WebContents, looks: readonly Look[]) {
  const gone = once(child, "destroyed");
  child.close();
  const tellings: Promise<void>[] = [];
  for (const look of looks) {
    tellings.push(tab.lookAll(look));
    await turn();
  }
  await Promise.all([...tellings, gone]);
  await turn();
  await turn();
}

export async function lookOfEveryTab({ page, result }: Run): Promise<void> {
  // The app gives Electron its own appearance as the theme (main.ts).
  nativeTheme.themeSource = "dark";
  const window = new BrowserWindow(HIDDEN);
  // The look the tabs last reported, which the More menu marks.
  let marked = "";
  const tab = openTab(window, {
    onState: (state) => {
      marked = state.look;
    },
    downloads: () => undefined,
    personDrives: () => false,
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
  await closedWhileAllTold(tab, third, ["light", "dark", "light"]);
  const closedHeld = await read([tab.page, second], [false, false]);
  await tab.lookAll("system");
  const fourth = await another(tab.page, [window.webContents, tab.page, second]);
  await closedWhileAllTold(tab, fourth, ["light", "dark", "light"]);
  const closedFree = await read([tab.page, second], [false, false]);
  const closing = { closedHeld, closedFree };
  writeFileSync(
    result,
    `${JSON.stringify({ unplaced, own, followed, ownAgain, over, closing })}\n`,
  );
}
