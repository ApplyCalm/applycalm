// The two programs this app stays connected to outside itself: agents on this computer, and
// ApplyCalm on another computer of the person's.
import type { BrowserWindow } from "electron";
import { serveOtherComputer } from "./other-computer-ipc.ts";
import { serveOutside } from "./outside-ipc.ts";

/** Starts both, and gives the ways to end them as the app quits. */
export function serveLinks(
  window: BrowserWindow,
  options: Parameters<typeof serveOutside>[1],
): readonly (() => Promise<void>)[] {
  return [serveOutside(window, options).quit, serveOtherComputer(window, options).quit];
}
