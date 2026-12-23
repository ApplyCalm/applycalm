// Where a file that a page of a tab downloads goes (ARCHITECTURE §4.5).
import type { DownloadItem, Event, WebContents } from "electron";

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
