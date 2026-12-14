// Where the window stood when the app last closed, so it opens there again, as T3 Code's
// DesktopWindow keeps its main window's bounds. A place is the window's frame on the screen.
import { readFile, rename } from "node:fs/promises";
import { writePrivateFile } from "@applycalm/core/private-file";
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

/** The window's bounds as it opens: its saved place while that fits a display, else the usual size. */
export function openingBounds(
  saved: Place | undefined,
  displays: readonly Bounds[],
): Bounds | typeof USUAL {
  if (saved === undefined || !displays.some((display) => fitsOn(saved, display))) return USUAL;
  return { x: saved.x, y: saved.y, width: saved.width, height: saved.height };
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

/** The saved place, or none when there is no file or the app cannot read it. */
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

/** Writes the place beside the old one and swaps it in, so a crash never leaves half a file. */
export async function writePlace(file: string, place: Place): Promise<void> {
  const next = `${file}.next`;
  await writePrivateFile(next, `${JSON.stringify(place)}\n`, { flush: true });
  await rename(next, file);
}
