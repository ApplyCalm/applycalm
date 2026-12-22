// Tells the count of active time each input of the person's, in the app's page and in its tabs
// (ROADMAP, Phase 1 exit test). It reads no key and no place of the pointer.
import { addActiveTime } from "@applycalm/core/active-time";
import { agentActsOn } from "@applycalm/browser-engine/presses";
import { app, type BrowserWindow, type WebContents } from "electron";
import { activeTime } from "./active-time.ts";
import type { Workspace } from "./workspace.ts";

/** The application the Workspace of `window` shows, by its page's address. */
function shownIn(window: BrowserWindow): number | undefined {
  const { hash } = new URL(window.webContents.getURL());
  const id = /^#workspace\/(\d{1,9})$/.exec(hash)?.[1];
  return id === undefined ? undefined : Number(id);
}

export interface WatchedWindow {
  readonly workspace: Workspace;
  /** Reports a time that could not be kept. */
  readonly failed: (error: unknown) => void;
  /** A test run's window never has the focus, so its input counts without it. */
  readonly background: boolean;
}

/**
 * Counts the person's input to the page of `window` and to every tab, those opened later too, and
 * gives what keeps the last of it as the app quits. An act of the agent's on a page is not theirs.
 */
export function watchActive(window: BrowserWindow, options: WatchedWindow): () => Promise<void> {
  const time = activeTime({
    now: () => performance.now(),
    keep: (application, ms) => options.workspace(addActiveTime(application, ms)),
  });
  const watch = (page: WebContents) => {
    const input = () => {
      if (window.isDestroyed() || agentActsOn(page)) return;
      if (!options.background && !window.isFocused()) return;
      time.input(shownIn(window)).catch(options.failed);
    };
    page.on("before-input-event", input);
    page.on("before-mouse-event", input);
  };
  watch(window.webContents);
  app.on("web-contents-created", (_event, page) => watch(page));
  window.on("blur", () => void time.leaves().catch(options.failed));
  return time.leaves;
}
