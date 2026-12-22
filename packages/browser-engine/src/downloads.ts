// Where a file that a page of a tab downloads goes (ARCHITECTURE §4.5).
import type { DownloadItem, Event, WebContents } from "electron";
import type { DownloadPlace, PlaceDownload } from "./tab.ts";

/** Where the pages of each tab have their downloads saved. */
export const placing = new WeakMap<WebContents, PlaceDownload>();

/**
 * Saves the download `item` of `from` where its tab places it (ARCHITECTURE §4.5). Any other
 * download is cancelled, so no Save dialog opens. A placement that throws cancels it too.
 */
export function place(event: Event, item: DownloadItem, from: WebContents | null): void {
  let placed: DownloadPlace | undefined;
  try {
    const stop = () => item.cancel();
    // A download whose tab closed before it came has no tab (Electron's Session::OnDownloadCreated).
    if (from !== null)
      placed = placing.get(from)?.({
        name: item.getFilename(),
        tabId: from.id,
        total: item.getTotalBytes(),
        stop,
      });
  } finally {
    if (placed === undefined) event.preventDefault();
  }
  if (placed === undefined) return;
  const { came, ended } = placed;
  item.setSavePath(placed.path);
  // Its place hears of its end once: at once for one the network broke off, which waits for a
  // resume that never comes and so is cancelled, and otherwise when Chromium ends it.
  let over = false;
  const end = (completed: boolean) => {
    if (over) return;
    over = true;
    ended(completed, item.getReceivedBytes());
  };
  item.on("updated", (_updated, state) => {
    if (state !== "interrupted") came(item.getReceivedBytes());
    else {
      end(false);
      item.cancel();
    }
  });
  item.once("done", (_done, state) => end(state === "completed"));
}
