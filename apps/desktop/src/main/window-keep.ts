// Keeps the window's place as T3 Code's DesktopWindow keeps its main window's bounds: a move,
// resize or maximize is saved half a second later, and the last place again as the app quits.
import { type BrowserWindow, screen } from "electron";
import {
  type Bounds,
  normalOnWindowDisplay,
  openingBounds,
  type Place,
  readPlace,
  SMALLEST,
  USUAL,
  writePlace,
} from "./window-place.ts";

const SAVE_AFTER_MS = 500;

export interface WindowPlace {
  /** Where the window opens. */
  readonly bounds: Bounds | typeof USUAL;
  /** Whether it opens maximized, as it was when the app last closed. */
  readonly maximized: boolean;
  /**
   * Keeps `window`'s page at its smallest size or larger, and saves each new place from now on.
   * The stop it returns saves the last place, for the app's quit to wait on.
   */
  readonly keep: (window: BrowserWindow) => () => Promise<void>;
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
 * Sets the window's smallest size to the page's smallest and the frame around it, and grows a
 * window whose page is smaller, as one kept at 960 by 640 is by its title bar.
 */
function fitSmallest(window: BrowserWindow): void {
  const frame = window.getBounds();
  const page = window.getContentBounds();
  window.setMinimumSize(
    SMALLEST.width + frame.width - page.width,
    SMALLEST.height + frame.height - page.height,
  );
  if (page.width < SMALLEST.width || page.height < SMALLEST.height)
    window.setContentSize(
      Math.max(page.width, SMALLEST.width),
      Math.max(page.height, SMALLEST.height),
    );
}

function keepPlace(window: BrowserWindow, file: string, restored: boolean): () => Promise<void> {
  fitSmallest(window);
  const first = window.getBounds();
  // A kept place that fits no display stays kept for that display until the window changes.
  let keeping = restored;
  let last: Place | undefined;
  let timer: NodeJS.Timeout | undefined;
  let writing: Promise<void> = Promise.resolve();
  const remember = (): void => {
    keeping ||= !sameBounds(window.getBounds(), first);
    if (keeping) last = placeOf(window) ?? last;
  };
  const save = async (): Promise<void> => {
    const place = last;
    if (place === undefined) return;
    const before = writing;
    // One write at a time to the file. The write before reports its own failure to its caller.
    writing = Promise.allSettled([before]).then(async () => writePlace(file, place));
    await writing;
  };
  const changed = () => {
    remember();
    clearTimeout(timer);
    timer = setTimeout(() => void save(), SAVE_AFTER_MS);
  };
  window.on("resize", changed);
  window.on("move", changed);
  window.on("maximize", changed);
  window.on("unmaximize", changed);
  window.on("close", remember);
  return async () => {
    clearTimeout(timer);
    if (!window.isDestroyed()) remember();
    await save();
  };
}

/** Where the window opens from the place kept in `file`, and what keeps its place from then on. */
export async function windowPlace(file: string): Promise<WindowPlace> {
  const saved = await readPlace(file);
  const bounds = openingBounds(saved, displays());
  const restored = saved !== undefined && bounds !== USUAL;
  return {
    bounds,
    maximized: restored && saved.maximized,
    keep: (window) => keepPlace(window, file, saved === undefined || restored),
  };
}
