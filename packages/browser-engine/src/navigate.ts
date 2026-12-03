// Moves the application's tab to a target the agent names (ARCHITECTURE §4.4): the guard decides
// from the reader's last read, and ApplyCalm loads the address it allows. A link is never clicked.
import type { Event, WebContents, WebContentsWillRedirectEventParams } from "electron";
import { decideNavigate, type NavigateRefusal, type Target } from "./guard/navigate.ts";
import { type PageReader, refusalAt } from "./snapshot.ts";
import { onLoadWithoutDocument } from "./stopped.ts";

export type NavigateResult =
  | { readonly opened: { readonly address: string; readonly title: string } }
  /** `download`: the address answered with a file, which the tab saves where it places it (§4.5). */
  | { readonly refused: NavigateRefusal | "download" }
  /** Chromium's words for why the page did not open, such as ERR_NAME_NOT_RESOLVED. */
  | { readonly failed: string };

// Chromium gives -3, ERR_ABORTED, to the document a load replaces as it stops it.
const ABORTED = -3;

type Ended =
  | { readonly parsed: true }
  | { readonly failed: string }
  | { readonly refused: "restricted_site" | "download" };

/**
 * Follows the tab from the load that starts next until the document it commits is parsed, or the
 * load fails. The page before keeps loading, and may be parsed, until then, and its events settle
 * Electron's loadURL, so only the tab's events after the start count.
 */
function followLoad(page: WebContents) {
  const { promise: ended, resolve: end } = Promise.withResolvers<Ended>();
  let started = false;
  let committed = false;
  // A newer load before the commit is followed in this one's place. After the commit, the page's
  // own script may try another address, and the document committed is still the one opened.
  const start = (details: { isMainFrame: boolean; isSameDocument: boolean }) => {
    if (details.isMainFrame && !details.isSameDocument) started = true;
  };
  const commit = () => {
    committed = started;
  };
  const parsed = () => {
    if (committed) end({ parsed: true });
  };
  const failed = (...failure: [unknown, number, string, string, boolean]) => {
    const [, code, description, , isMainFrame] = failure;
    if (started && isMainFrame && code !== ABORTED) end({ failed: description });
  };
  // A redirect to a restricted site is stopped before any request reaches it, and the tab stays
  // where it was, as the owner chose on 2026-12-02 (layer 5).
  const redirected = (details: Event<WebContentsWillRedirectEventParams>) => {
    if (!started || !details.isMainFrame || refusalAt(details.url) !== "restricted_site") return;
    details.preventDefault();
    end({ refused: "restricted_site" });
  };
  const stopped = () => {
    if (started) end(committed ? { parsed: true } : { failed: "ERR_FAILED" });
  };
  // After the commit, a stopped move of the page's own leaves the document committed. Chromium may
  // have stopped parsing it as the move started, and then no dom-ready comes.
  const noDocument = (why: "stopped" | "download") => {
    if (!started) return;
    if (committed) end({ parsed: true });
    else end(why === "download" ? { refused: why } : { failed: "ERR_ABORTED" });
  };
  const unfollow = onLoadWithoutDocument(page, noDocument);
  page.on("did-start-navigation", start);
  page.on("did-navigate", commit);
  page.on("dom-ready", parsed);
  page.on("did-fail-load", failed);
  page.on("did-stop-loading", stopped);
  page.on("will-redirect", redirected);
  const stop = () => {
    page.off("did-start-navigation", start);
    page.off("did-navigate", commit);
    page.off("dom-ready", parsed);
    page.off("did-fail-load", failed);
    page.off("did-stop-loading", stopped);
    page.off("will-redirect", redirected);
    unfollow();
  };
  return { ended, stop };
}

/**
 * Loads `address` until its document is parsed. A page whose pictures never answer never ends
 * loading, so the wait ends at its document.
 */
async function load(page: WebContents, address: string): Promise<Ended> {
  const loading = followLoad(page);
  try {
    // Electron marks loadURL's promise as handled. The tab's events tell how the load ended.
    void page.loadURL(address);
    return await loading.ended;
  } finally {
    loading.stop();
  }
}

/**
 * Opens `target` in `page` when the guard allows it, from the application's job link and what
 * `reader` read there. The sites the person confirms join the named hosts with "Confirm site".
 */
export async function navigateTab(
  page: WebContents,
  reader: PageReader,
  jobLink: string,
  target: Target,
): Promise<NavigateResult> {
  const decision = decideNavigate(target, {
    jobLink,
    links: reader.links(),
    namedHosts: reader.namedHosts(),
  });
  if (decision.verdict === "refuse") return { refused: decision.reason };
  const ended = await load(page, decision.address);
  if (!("parsed" in ended)) return ended;
  // A page's own script can still move the tab to a restricted site, which layer 5 refuses.
  if (refusalAt(page.getURL()) === "restricted_site") return { refused: "restricted_site" };
  return { opened: { address: page.getURL(), title: page.getTitle() } };
}
