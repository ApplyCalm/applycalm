// Where the window stood when the app last closed, so it opens there again, as T3 Code's
// DesktopWindow keeps its main window's bounds. A place is the window's frame on the screen.
import { renameSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { writePrivateFileSync } from "@applycalm/core/private-file";
import { Option, Schema } from "effect";
import { isMissing } from "./file-errors.ts";

/** The page's smallest size (DESIGN.md, "At the smallest window size"). */
export const SMALLEST = { width: 960, height: 640 } as const;
/** The window's size before it has a place. */
export const USUAL = { width: 1280, height: 800 } as const;

// A window snapped to a display's edge can be reported 1 px past it, as T3 Code found.
const EDGE_PX = 1;

const Place = Schema.Struct({
  x: Schema.Int,
  y: Schema.Int,
  width: Schema.Int.check(Schema.isGreaterThanOrEqualTo(SMALLEST.width)),
  height: Schema.Int.check(Schema.isGreaterThanOrEqualTo(SMALLEST.height)),
  maximized: Schema.Boolean,
});
export type Place = typeof Place.Type;
const readPlaceJson = Schema.decodeUnknownOption(Schema.fromJsonString(Place));

export interface Bounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const fitsOn = (window: Bounds, display: Bounds): boolean =>
  window.x >= display.x - EDGE_PX &&
  window.y >= display.y - EDGE_PX &&
  window.x + window.width <= display.x + display.width + EDGE_PX &&
  window.y + window.height <= display.y + display.height + EDGE_PX;

export interface Opening {
  /** Where the window opens: its kept place while that fits a display, else the usual size. */
  readonly bounds: Bounds | typeof USUAL;
  /** Whether it opens maximized, as it was when the app last closed, on any display. */
  readonly maximized: boolean;
  /** Whether a change is kept at once. A kept place that fits no display waits for the window to change. */
  readonly keeping: boolean;
}

/** How the window opens from its kept place, as T3 Code's `resolveInitialMainWindowBounds`. */
export function opening(saved: Place | undefined, displays: readonly Bounds[]): Opening {
  if (saved === undefined) return { bounds: USUAL, maximized: false, keeping: true };
  const { x, y, width, height, maximized } = saved;
  if (!displays.some((display) => fitsOn(saved, display)))
    return { bounds: USUAL, maximized, keeping: false };
  return { bounds: { x, y, width, height }, maximized, keeping: true };
}

function overlap(one: Bounds, other: Bounds): number {
  const width = Math.min(one.x + one.width, other.x + other.width) - Math.max(one.x, other.x);
  const height = Math.min(one.y + one.height, other.y + other.height) - Math.max(one.y, other.y);
  return width > 0 && height > 0 ? width * height : 0;
}

const displayOf = (bounds: Bounds, displays: readonly Bounds[]): Bounds | undefined =>
  displays.reduce<Bounds | undefined>(
    (best, display) =>
      overlap(bounds, display) > (best === undefined ? 0 : overlap(bounds, best)) ? display : best,
    undefined,
  );

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/**
 * A maximized window's normal place, on the display the window is on: the normal place can lie
 * on another display, or across two, as T3 Code's `normalBoundsOnWindowDisplay` finds.
 */
export function normalOnWindowDisplay(
  normal: Bounds,
  window: Bounds,
  displays: readonly Bounds[],
): Bounds {
  const target = displayOf(window, displays);
  if (target === undefined || fitsOn(normal, target)) return normal;
  const source = displayOf(normal, displays) ?? target;
  const width = Math.min(normal.width, target.width);
  const height = Math.min(normal.height, target.height);
  return {
    x: clamp(target.x + normal.x - source.x, target.x, target.x + target.width - width),
    y: clamp(target.y + normal.y - source.y, target.y, target.y + target.height - height),
    width,
    height,
  };
}

/** A failed read leaves the saved place alone until the person moves or resizes the window. */
export async function openingFrom(
  file: string,
  displays: readonly Bounds[],
  failed: (error: unknown) => void,
): Promise<Opening> {
  try {
    return opening(await readPlace(file), displays);
  } catch (error) {
    failed(error);
    return { bounds: USUAL, maximized: false, keeping: false };
  }
}

/** What saves each place in `file`. Where that fails, `failed` hears of it once. */
export function placeSaver(file: string, failed: (error: unknown) => void): (place: Place) => void {
  let told = false;
  return (place) => {
    try {
      writePlace(file, place);
    } catch (error) {
      if (!told) failed(error);
      told = true;
    }
  };
}

/** The saved place, or none when the file is missing or malformed. */
export async function readPlace(file: string): Promise<Place | undefined> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
  // A place the app cannot read only opens the window at the usual size, and the next save mends it.
  return Option.getOrUndefined(readPlaceJson(text));
}

/**
 * Writes the place beside the old one and swaps it in, so a crash never leaves half a file. It
 * writes without leaving the thread, so no write overlaps another and the app's exit cuts none.
 */
export function writePlace(file: string, place: Place): void {
  const next = `${file}.next`;
  writePrivateFileSync(next, Buffer.from(`${JSON.stringify(place)}\n`));
  renameSync(next, file);
}
