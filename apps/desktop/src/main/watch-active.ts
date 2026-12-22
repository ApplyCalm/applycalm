// Tells the count of active time each input of the person's, in the app's page and in its tabs
// (ROADMAP, Phase 1 exit test). It reads no key and no place of the pointer.
import { addActiveTime } from "@applycalm/core/active-time";
import { agentActsOn } from "@applycalm/browser-engine/presses";
import { app, type BrowserWindow, type WebContents } from "electron";
import { activeTime, type ActiveTime, applicationAt } from "./active-time.ts";
import type { Workspace } from "./workspace.ts";

export interface WatchedWindow {
  readonly workspace: Workspace;
  /** Reports a time that could not be kept. */
  readonly failed: (error: unknown) => void;
  /** A test run's window never has the focus, so its input counts without it. */
  readonly background: boolean;
}

/**
 * Counts the person's input to the page of `window` and to every tab, those opened later too, and
 * gives the count, whose last part is kept as the app quits. An act of the agent's on a page is
 * not theirs.
 */
export function watchActive(window: BrowserWindow, options: WatchedWindow): ActiveTime {
  const time = activeTime({
    now: () => performance.now(),
    keep: (application, ms) => options.workspace(addActiveTime(application, ms)),
  });
  const watch = (page: WebContents) => {
    const input = () => {
      if (window.isDestroyed() || agentActsOn(page)) return;
      if (!options.background && !window.isFocused()) return;
      time.input(applicationAt(window.webContents.getURL())).catch(options.failed);
    };
    page.on("before-input-event", input);
    page.on("before-mouse-event", input);
  };
  watch(window.webContents);
  app.on("web-contents-created", (_event, page) => watch(page));
  window.on("blur", () => void time.leaves().catch(options.failed));
  return time;
}
