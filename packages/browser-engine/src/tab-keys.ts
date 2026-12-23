// Who has the keyboard while a page is on show: the app takes its own shortcuts from the page, and
// gives the page the keys when the person asks for it. It takes the mouse while they point.
import type { BrowserWindow, Input, MouseInputEvent, Rectangle, WebContents } from "electron";
import { agentSends, personTakes } from "./presses.ts";

export interface KeyOptions {
  /** Whether the app takes this press of the person's, so the page never sees it. */
  readonly takesKey?: (press: Input) => boolean;
  /**
   * Whether the app takes this move or press of the person's mouse in `page`, so the page never
   * sees it, as while they point at a field. A wheel is not among them and scrolls the page.
   */
  readonly takesMouse?: (page: WebContents, mouse: Mouse) => boolean;
}

/** What the person's mouse does in a page, and where in the page's view. */
export interface Mouse extends Pick<MouseInputEvent, "type"> {
  readonly at: { readonly x: number; readonly y: number };
  /** It is of the main button, and not of one that opens a menu or scrolls. */
  readonly clicks: boolean;
}

/** What shows a page: the window, and where in it the page's view is. */
interface Shows {
  readonly window: BrowserWindow;
  readonly bounds: Rectangle | undefined;
  readonly options: KeyOptions;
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
    if (event.defaultPrevented || agentSends(page, press) || takes?.(press) !== true) return;
    event.preventDefault();
    // The page never sees it, so it counts for no form the page sends. It names no watch, so
    // the tab stays whose it is.
    personTakes(page, press, press);
  });
}

const MAIN = { button: "left" } as const;

/** Keeps from `page` what the person's mouse does that the app takes. It then counts for nothing. */
export function keepMouse(page: WebContents, shows: Shows): void {
  page.on("before-mouse-event", (event, { type, globalX = 0, globalY = 0, button }) => {
    // The person's mouse cannot reach a page the app hides, though the agent's can.
    if (shows.window.isDestroyed() || shows.bounds === undefined) return;
    // A frame of another site gives its own x and y, so the place comes from the screen's.
    const { x, y } = shows.window.getContentBounds();
    const at = { x: globalX - x - shows.bounds.x, y: globalY - y - shows.bounds.y };
    const zoom = page.getZoomFactor();
    if (agentSends(page, { type, at: { x: at.x / zoom, y: at.y / zoom } })) return;
    const clicks = button === MAIN.button;
    if (shows.options.takesMouse?.(page, { type, at, clicks }) === true) event.preventDefault();
  });
}

/** Gives `page` the keys, in a window the person is in. False when it holds no page yet. */
export function giveKeys(window: BrowserWindow, page: WebContents): boolean {
  if (page.getURL() === "") return false;
  // On macOS Electron brings the window forward with them, as Review the form says.
  if (window.isFocused()) page.focus();
  return true;
}
