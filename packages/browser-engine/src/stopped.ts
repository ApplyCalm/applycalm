// A load the tab stops, or that turns into a file to download, commits no document, and Electron
// then sends no event for it (ARCHITECTURE §4.4). These tell the tab's followers that it ended.
import type { WebContents } from "electron";

interface Stoppable {
  readonly isMainFrame: boolean;
  readonly defaultPrevented: boolean;
}

/**
 * Calls `then` when a main-frame navigation or redirect of `page` is stopped by any listener,
 * once every listener has seen it, or turns into a download. Returns the way to stop following.
 */
export function onLoadWithoutDocument(
  page: WebContents,
  then: (why: "stopped" | "download") => void,
): () => void {
  const stopped = (details: Stoppable) => {
    if (!details.isMainFrame) return;
    setImmediate(() => {
      if (details.defaultPrevented) then("stopped");
    });
  };
  const downloaded = (...download: [unknown, unknown, WebContents]) => {
    const [, , from] = download;
    if (from === page) then("download");
  };
  // Taken now, as a tab closed since throws when its session is asked for.
  const { session } = page;
  page.on("will-redirect", stopped);
  page.on("will-frame-navigate", stopped);
  session.on("will-download", downloaded);
  return () => {
    page.off("will-redirect", stopped);
    page.off("will-frame-navigate", stopped);
    session.off("will-download", downloaded);
  };
}
