// Keeps the window's place as T3 Code's DesktopWindow keeps its main window's bounds: a move,
// resize or maximize is saved half a second later, and the last place as the window closes.
import { join } from "node:path";
import { type BrowserWindow, screen } from "electron";
import {
  type Bounds,
  normalOnWindowDisplay,
  type Opening,
  openingFrom,
  type Place,
  SMALLEST,
  USUAL,
  placeSaver,
} from "./window-place.ts";

const SAVE_AFTER_MS = 500;

export interface WindowPlace extends Opening {
  /** Puts `window` at its opening place, and saves each new place from now on. */
  readonly keep: (window: BrowserWindow, hidden: boolean) => void;
}

const displays = (): Bounds[] => screen.getAllDisplays().map((display) => display.bounds);

const sameBounds = (one: Bounds, other: Bounds): boolean =>
  one.x === other.x &&
  one.y === other.y &&
  one.width === other.width &&
  one.height === other.height;

/** The window's place now, or none while it is minimized, which keeps the place it had. */
function placeOf(window: BrowserWindow): Place | undefined {
  if (window.isMinimized()) return undefined;
  const bounds = window.getBounds();
  const maximized = window.isMaximized();
  const normal =
    maximized || window.isFullScreen()
      ? normalOnWindowDisplay(window.getNormalBounds(), bounds, displays())
      : bounds;
  return { ...normal, maximized };
}

/**
 * Puts the window at `bounds`, or centred at the usual size, and grows a page smaller than the
 * smallest, as a window kept at 960 by 640 is by its title bar.
 */
function placeAt(window: BrowserWindow, bounds: Bounds | typeof USUAL): void {
  if ("x" in bounds) window.setBounds(bounds);
  else {
    window.setSize(bounds.width, bounds.height);
    window.center();
  }
  const page = window.getContentBounds();
  if (page.width < SMALLEST.width || page.height < SMALLEST.height)
    window.setContentSize(
      Math.max(page.width, SMALLEST.width),
      Math.max(page.height, SMALLEST.height),
    );
}

function keepPlace(
  window: BrowserWindow,
  hidden: boolean,
  start: Opening,
  saves: (place: Place) => void,
): void {
  placeAt(window, start.bounds);
  // Until the window first shows, it stays maximized as it was kept: it maximizes only as it
  // shows, and a hidden test run's never does, also where it is there unseen (reveal.ts).
  let shown = false;
  if (!hidden)
    window.once("show", () => {
      shown = true;
    });
  const now = (): Place | undefined => {
    const place = placeOf(window);
    return place === undefined || shown ? place : { ...place, maximized: start.maximized };
  };
  // The usual place a kept place off every display gave way to, maximized as the kept one was.
  const fallback = window.getBounds();
  let keeping = start.keeping;
  let last = keeping ? now() : undefined;
  let timer: NodeJS.Timeout | undefined;
  const remember = (): void => {
    const place = now();
    if (place === undefined) return;
    keeping ||= !sameBounds(place, fallback) || place.maximized !== start.maximized;
    if (keeping) last = place;
  };
  const save = (): void => {
    clearTimeout(timer);
    if (last !== undefined) saves(last);
  };
  const changed = (): void => {
    remember();
    clearTimeout(timer);
    timer = setTimeout(save, SAVE_AFTER_MS);
  };
  window.on("resize", changed);
  window.on("move", changed);
  window.on("maximize", changed);
  window.on("unmaximize", changed);
  // Every close ends here, a page's own too, which skips "close". A quit closes the window once
  // its stops have ended, so a move made while a turn stopped is kept too.
  window.on("closed", save);
}

/** How the window opens from the place kept in `userData`, and what keeps its place from then on. */
export async function windowPlace(
  userData: string,
  failed: (error: unknown) => void,
): Promise<WindowPlace> {
  const file = join(userData, "window.json");
  const start = await openingFrom(file, displays(), failed);
  const saves = placeSaver(file, failed);
  return { ...start, keep: (window, hidden) => keepPlace(window, hidden, start, saves) };
}
