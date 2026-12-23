// Who has the keyboard while a page is on show: the app takes its own shortcuts from the page, and
// gives the page the keys when the person asks for it.
import type { BrowserWindow, Input, WebContents } from "electron";
import { agentPresses, personTakes } from "./presses.ts";

export interface KeyOptions {
  /** Whether the app takes this press of the person's, so the page never sees it. */
  readonly takesKey?: (press: Input) => boolean;
}

export interface KeyTab {
  /** Gives the page on show the keys, in a window the person is in. False when none shows. */
  readonly focus: () => boolean;
}

/** Keeps from `page` each press of the person's that the app takes. */
export function keepKeys(page: WebContents, takes: KeyOptions["takesKey"]): void {
  page.on("before-input-event", (event, press) => {
    // A press an act of the agent's sends is the page's, and none of those reaches the app.
    // One a job's link holds back (main/job-links.ts) does nothing in the app either.
    if (event.defaultPrevented || agentPresses(page) || takes?.(press) !== true) return;
    event.preventDefault();
    // The page never sees it, so it counts for no form the page sends. It names no watch, so
    // the tab stays whose it is.
    personTakes(page, press, press);
  });
}

/** Gives `page` the keys, in a window the person is in. False when it holds no page yet. */
export function giveKeys(window: BrowserWindow, page: WebContents): boolean {
  if (page.getURL() === "") return false;
  // On macOS Electron brings the window forward with them, as Review the form says.
  if (window.isFocused()) page.focus();
  return true;
}
