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
 * What may be asked of the tabs as Chromium ends the session of the closing tab on show, the
 * third: its close again, a picture of it, a look for it, and a look for every tab. Says whether
 * the look for it left the first tab's look alone, and whether a picture came.
 */
async function askedAtEnd(tab: BrowserTab, last: Look) {
  tab.close(2);
  const picture = tab.picture();
  const before = lookOf(tab.page);
  const own = tab.look(before === "dark" ? "light" : "dark");
  const kept = lookOf(tab.page) === before;
  await Promise.all([own, tab.lookAll(last)]);
  return { kept, pictured: (await picture) !== undefined };
}

/** What is asked as Chromium ends the session of a closing tab the look holds. */
type AtEnd<T> = (tab: BrowserTab, last: Look) => Promise<T>;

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
  const gone = once(child, "destroyed");
  const tellings: Promise<void>[] = [];
  const last = looks.at(-1) ?? "system";
  const atEnd = child.debugger.isAttached()
    ? once(child.debugger, "detach").then(() => ask(tab, last))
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
  writeFileSync(
    result,
    `${JSON.stringify({ unplaced, own, followed, ownAgain, over, closing })}\n`,
  );
}
