// What tab-run.ts has the tab's page do while the frame watch waits on a frame that never comes:
// its renderer crashes. The watch looks at the page's frames on a timer, so it must not throw in
// the main process once they are gone, and the wait must end. It runs last, as the page is gone.
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import type { WebContents } from "electron";
import { frameWatchOf } from "../../../../packages/browser-engine/src/frames.ts";

/** Whether a wait of `limit` ms ended, and what the main process threw meanwhile. */
export async function crashDuringFrameWait(tab: WebContents, page: string, limit: number) {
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
