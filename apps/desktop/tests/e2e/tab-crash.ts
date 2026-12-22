// What tab-run.ts has renderers do while the frame watch follows them: one crashes while its page
// waits on a navigation, and the tab's own crashes during a wait on a frame that never comes. The
// watch must throw nothing in the main process. The tab's crash runs last, as its page is gone.
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { BrowserWindow, type WebContents } from "electron";
import { frameWatchOf } from "../../../../packages/browser-engine/src/frames.ts";

/** Whether a wait of `limit` ms ended, and what the main process threw meanwhile. */
async function crashDuringFrameWait(tab: WebContents, page: string, limit: number) {
  const thrown: string[] = [];
  const note = (error: Error) => thrown.push(error.message);
  process.on("uncaughtException", note);
  const reader = pageReaderFor(tab, limit);
  try {
    await navigateTab(tab, reader, new URL("/never-form", page).href, { kind: "job-link" });
    const waiting = frameWatchOf(tab).wait(limit, new AbortController().signal);
    tab.forcefullyCrashRenderer();
    await waiting;
    return { ended: true, thrown };
  } finally {
    await reader.close();
    process.off("uncaughtException", note);
  }
}

/**
 * Opens `page` in `tab` and crashes its renderer while its next navigation waits on an address never
 * answered, as a held form keeps it waiting.
 */
export async function crashesLoading(tab: WebContents, page: string): Promise<void> {
  await tab.loadURL(page);
  const started = new Promise<void>((resolve) => tab.once("did-start-navigation", () => resolve()));
  // Ahead of the watch, whose throw would keep a later listener from hearing the stop.
  const stopped = new Promise<void>((resolve) =>
    tab.prependOnceListener("did-stop-loading", () => resolve()),
  );
  const loading = tab.loadURL(new URL("/never", page).href).then(
    () => "loaded",
    () => "ended",
  );
  await Promise.race([started, loading]);
  tab.forcefullyCrashRenderer();
  await Promise.race([stopped, loading]);
}

/**
 * Crashes a page of its own as it loads another, and gives what the main process threw meanwhile.
 * The owner saw it throw on 2026-12-04.
 */
async function crashDuringNavigation(page: string) {
  const thrown: string[] = [];
  const note = (error: Error) => thrown.push(error.message);
  process.on("uncaughtException", note);
  const tab = new BrowserWindow({ show: false }).webContents;
  frameWatchOf(tab);
  try {
    await crashesLoading(tab, page);
    await new Promise((resolve) => setImmediate(resolve));
    return { thrown };
  } finally {
    process.off("uncaughtException", note);
    tab.close();
  }
}

/** How the frame watch fares as renderers crash: one on its way to a page, then the tab's own. */
export const pageEnds = async (tab: WebContents, page: string, limit: number) => ({
  crashedLoading: await crashDuringNavigation(page),
  crashed: await crashDuringFrameWait(tab, page, limit),
});
