// Waits for a load the app itself starts. Electron can fail its promise with the end of the page
// before, when that one was still loading, though the new page goes on and opens.
import { once } from "node:events";
import type { WebContents } from "electron";

/** Whether `cause` tells of a load of another address than `address`. */
const ofAnother = (cause: unknown, address: string): boolean =>
  cause instanceof Error && "url" in cause && cause.url !== address;

/** Loads `address`, which sends the tab on to no other, in `page`, and waits until it has loaded. */
export async function ownLoad(page: WebContents, address: string): Promise<void> {
  const finished = once(page, "did-finish-load");
  try {
    await page.loadURL(address);
  } catch (cause) {
    if (!ofAnother(cause, address)) throw cause;
    await finished;
  }
}
