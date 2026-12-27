// Where the page puts the browser pane, in the window's own pixels.
import type { BrowserWindow } from "electron";
import { type Bounds, toWindowPixels } from "../shared/browser.ts";

/** Where the pane is in the window's own pixels, and where it was last. */
export function panePlace(window: BrowserWindow) {
  let bounds: Bounds | undefined;
  // The pane gives no place while the person is on another screen.
  let last: Bounds | undefined;
  // The page sends its own pixels. The window's zoom is read each time, as the person may change it.
  const inPixels = (at: Bounds | undefined) =>
    at === undefined ? undefined : toWindowPixels(at, window.webContents.getZoomFactor());
  return {
    now: () => inPixels(bounds),
    last: () => inPixels(last),
    /** Takes the pane's new place, and gives it as `now` does. */
    move: (place: Bounds | undefined) => {
      bounds = place;
      last = place ?? last;
      return inPixels(bounds);
    },
  };
}
