import type { BrowserWindow, WebContents } from "electron";
import { lookOf, setLook } from "./look.ts";
import { ownLoad } from "./own-load.ts";
import { opensPage, pageEmptied } from "./page-owners.ts";
import { forgetStarted } from "./page-started.ts";

type Failure = { readonly failed: "ERR_FAILED" | "ERR_TIMED_OUT" };
const starting = new WeakMap<WebContents, Promise<void | Failure>>();
const latest = new WeakMap<WebContents, symbol>();
const blank = new WeakSet<WebContents>();
const EMPTY = "about:blank";

export const preparing = (page: WebContents): boolean => starting.has(page);

// Electron needs a running renderer to acknowledge the scheme. Starting it on the site itself
// lets the first script see the app's scheme before the tab's own choice takes effect.
async function start(page: WebContents, limit: number): Promise<void | Failure> {
  blank.add(page);
  const { promise: late, resolve } = Promise.withResolvers<Failure>();
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    resolve({ failed: "ERR_TIMED_OUT" });
    if (!page.isDestroyed()) page.stop();
  }, limit);
  try {
    const prepare = async (): Promise<void | Failure> => {
      if (page.isCrashed() || page.getURL() !== EMPTY) await page.loadURL(EMPTY);
      if (expired) return;
      await setLook(page, lookOf(page));
      // A detached debugger reapplies the look on the next turn, too late for the first script.
      if (lookOf(page) !== "system" && !page.debugger.isAttached()) return { failed: "ERR_FAILED" };
    };
    return await Promise.race([prepare(), late]);
  } catch {
    return { failed: "ERR_FAILED" };
  } finally {
    clearTimeout(timer);
    starting.delete(page);
  }
}

export function beforeFirstPage(page: WebContents, limit: number) {
  const pending = starting.get(page);
  if (pending !== undefined) return pending;
  if (lookOf(page) === "system" || page.isDestroyed()) return undefined;
  const address = page.getURL();
  if (address !== "" && !(blank.has(page) && address === EMPTY)) return undefined;
  // A timed-out startup can still be stopping when the next address arrives.
  if (!blank.has(page) && page.isLoading()) return undefined;
  // loadURL reports loading synchronously. Record the pending start before the pane hears it.
  const ready = Promise.resolve().then(() => start(page, limit));
  starting.set(page, ready);
  return ready;
}

/** The address bar and search results wait for the colour, then start the load. */
export async function openAddress(
  page: WebContents,
  address: URL,
  { window, limit }: { window: BrowserWindow; limit: number },
  reportFailure: (reason?: string) => void,
): Promise<void> {
  const ready = beforeFirstPage(page, limit);
  if (ready) {
    const request = Symbol();
    latest.set(page, request);
    const failure = await ready;
    if (latest.get(page) !== request) return;
    latest.delete(page);
    // A WebContentsView can outlive the window that opened it.
    if (window.isDestroyed()) return;
    if (failure && !page.isDestroyed()) return reportFailure(failure.failed);
  }
  if (page.isDestroyed()) return;
  opensPage(page, address.href, "person");
  // Electron already reported why the site failed through did-fail-load.
  page.loadURL(address.href).catch(() => reportFailure());
}

const leave = (event: Electron.Event) => event.preventDefault();

/**
 * Puts `page` back as it was before its first page, with no history to go back to, as its
 * application was deleted. A page that asks to stay has no say in that. Once `over` aborts it stays as
 * it is, and this fails.
 */
export async function emptyPage(page: WebContents, over?: AbortSignal): Promise<void> {
  // One that aborted before tells of it no more.
  over?.throwIfAborted();
  // Marked as it commits: the tab reports while it loads, and a page still there is not blank.
  const commit = (_event: unknown, url: string) => {
    // The site's own page can still come before the empty one.
    if (url !== EMPTY) return;
    blank.add(page);
    page.navigationHistory.clear();
    pageEmptied(page);
    forgetStarted(page);
  };
  page.on("will-prevent-unload", leave);
  page.prependListener("did-navigate", commit);
  const { promise: late, reject } = Promise.withResolvers<never>();
  const stop = () => {
    if (!page.isDestroyed()) page.stop();
    reject(over?.reason);
  };
  over?.addEventListener("abort", stop, { once: true });
  try {
    await Promise.race([ownLoad(page, EMPTY), late]);
  } finally {
    over?.removeEventListener("abort", stop);
    page.off("will-prevent-unload", leave);
    page.off("did-navigate", commit);
  }
}

// A download leaves the empty document in place. Restarting a crashed renderer can add another.
// Wait for the first site to commit before removing those entries.
export function pageName(page: WebContents) {
  const address = page.getURL();
  if (blank.has(page)) {
    const history = page.navigationHistory;
    if (
      address === EMPTY ||
      address === "" ||
      history.getEntryAtIndex(history.getActiveIndex())?.url === EMPTY
    )
      return { address: "", title: "" };
    while (history.getEntryAtIndex(0)?.url === EMPTY) {
      if (!history.removeEntryAtIndex(0))
        throw new Error("The browser could not remove its initial empty page.");
    }
    blank.delete(page);
  }
  return { address, title: page.getTitle() };
}
