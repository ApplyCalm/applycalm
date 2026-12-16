// How a tab's last load failed, kept with the tab from its first page on, so a reader made while
// Chromium shows its page for that load, as after the person switches applications, reads the page
// as the reader before it did (ARCHITECTURE §4.4).
import type { WebContents } from "electron";

// Chromium gives -3, ERR_ABORTED, to the document a load replaces as it stops it.
const ABORTED = -3;

const watches = new WeakMap<WebContents, () => string | undefined>();

function followFailures(page: WebContents): () => string | undefined {
  let failure: string | undefined;
  // Chromium's page for a failed load commits with no did-navigate, so a document that does ends it.
  page.on("did-navigate", () => {
    failure = undefined;
  });
  page.on("did-fail-load", (...failed: [unknown, number, string, string, boolean]) => {
    const [, code, why, , isMainFrame] = failed;
    if (isMainFrame && code !== ABORTED) failure = why;
  });
  return () => failure;
}

/**
 * How `page`'s last load failed while Chromium shows its page for it, as ERR_NAME_NOT_RESOLVED,
 * followed from now when nothing follows it yet.
 */
export function failedLoadOf(page: WebContents): () => string | undefined {
  const known = watches.get(page);
  if (known !== undefined) return known;
  const watch = followFailures(page);
  watches.set(page, watch);
  return watch;
}
