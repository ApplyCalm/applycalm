// Follows the frames of a tab's page that have begun to load a document and not yet committed it,
// from the moment the tab is made, so a reader made later knows each frame already on its way.
import type { WebContents, WebFrameMain } from "electron";

/** What Electron tells of a frame's navigation as it starts. */
interface Start {
  readonly isMainFrame: boolean;
  readonly isSameDocument: boolean;
  readonly frame: WebFrameMain | null;
}

export interface FrameWatch {
  /** Waits until no frame is on its way, for `limit` milliseconds at most, or until `cancel`. */
  readonly wait: (limit: number, cancel: AbortSignal) => Promise<void>;
  /** How many documents the page's frames have committed since the watch began, not counting Chromium's page for a failed load. */
  readonly commits: () => number;
}

const watches = new WeakMap<WebContents, FrameWatch>();

// Electron tells of no frame removed before its document commits, so a wait looks this often.
const LOOK_MS = 100;

/**
 * The frames on `page`, none once it has no main frame to read. A renderer that crashes while its
 * page waits on a navigation leaves the main frame disposed, and reading its frames would throw. A
 * frame of another site has a process of its own, which can crash alone, and shows nothing then.
 */
export const framesOf = (page: WebContents): WebFrameMain[] =>
  page.isDestroyed() || page.mainFrame.isDestroyed()
    ? []
    : page.mainFrame.framesInSubtree.filter((frame) => !frame.isDestroyed());

/**
 * The id of the frame of `page` that runs as `routingId` in the process `processId`, which stays the
 * frame's own whatever document it shows, or nothing once it has gone.
 */
export const frameIdOf = (page: WebContents, processId: number, routingId: number) =>
  framesOf(page).find((each) => each.processId === processId && each.routingId === routingId)
    ?.frameTreeNodeId;

/** Lets go of each frame in `coming` that has left the page. */
function forgetRemoved(page: WebContents, coming: Set<number>): void {
  const frames = framesOf(page);
  const present = new Set(frames.map((each) => each.frameTreeNodeId));
  for (const id of coming) if (!present.has(id)) coming.delete(id);
}

/**
 * Playwright, when it connects while a frame is on its way, does not know the frame, so a read
 * would show it empty where a connection made before shows its document. The watch lives as long
 * as the page.
 */
function followFrames(page: WebContents): FrameWatch {
  const coming = new Set<number>();
  const waiting = new Set<() => void>();
  let commits = 0;
  const settle = () => {
    forgetRemoved(page, coming);
    if (coming.size > 0) return;
    for (const wake of waiting) wake();
    waiting.clear();
  };
  // A frame's document commits, or fails to, in the frame's own process.
  const ended = (isMainFrame: boolean, processId: number, routingId: number) => {
    const frame = isMainFrame ? undefined : frameIdOf(page, processId, routingId);
    if (frame !== undefined) coming.delete(frame);
    settle();
  };
  page.on("did-start-navigation", ({ isMainFrame, isSameDocument, frame }: Start) => {
    if (isSameDocument) return;
    if (isMainFrame) coming.clear();
    else if (frame !== null) coming.add(frame.frameTreeNodeId);
  });
  page.on(
    "did-frame-navigate",
    (...navigated: [unknown, string, number, string, boolean, number, number]) => {
      commits += 1;
      ended(navigated[4], navigated[5], navigated[6]);
    },
  );
  page.on(
    "did-fail-load",
    (...failure: [unknown, number, string, string, boolean, number, number]) =>
      ended(failure[4], failure[5], failure[6]),
  );
  // A tab that stops loading has no frame on its way.
  page.on("did-stop-loading", () => {
    coming.clear();
    settle();
  });
  return {
    commits: () => commits,
    wait: async (limit, cancel) => {
      settle();
      if (coming.size === 0 || cancel.aborted) return;
      const { promise, resolve } = Promise.withResolvers<void>();
      const wake = () => resolve();
      waiting.add(wake);
      const timer = setTimeout(wake, limit);
      const looking = setInterval(settle, LOOK_MS);
      cancel.addEventListener("abort", wake);
      await promise;
      clearTimeout(timer);
      clearInterval(looking);
      cancel.removeEventListener("abort", wake);
      waiting.delete(wake);
    },
  };
}

/** The watch of `page`'s frames, begun now when the page has none yet. */
export function frameWatchOf(page: WebContents): FrameWatch {
  const known = watches.get(page);
  if (known !== undefined) return known;
  const watch = followFrames(page);
  watches.set(page, watch);
  return watch;
}
