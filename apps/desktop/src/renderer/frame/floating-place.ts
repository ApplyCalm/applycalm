// Where the small view of the agent's tab lies on the page beside the sidebar (FloatingTab.tsx).
// The place counts from the end and the foot, so it is the same in both directions and in any
// window.
import { Option, Schema } from "effect";

/** The window's size, and how much of it the sidebar takes from the start edge. */
export interface Room {
  readonly width: number;
  readonly height: number;
  readonly start: number;
}

const PlaceSchema = Schema.Struct({ end: Schema.Finite, foot: Schema.Finite });
/** How far the view is from the end and the foot of its room. */
export type Place = typeof PlaceSchema.Type;

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** T3 Code's default width and gap (previewMiniPlayerLayout.ts). */
export const FLOATING_WIDTH = 320;
const GAP = 12;
/** The bar holds the grip, two words of the role and its buttons. */
const LEAST_WIDTH = 240;
/** How tall the picture may be, and in a window that shows a page and its list with less room. */
const MOST_HEIGHT = 320;
const SMALL_HEIGHT = 180;
const SMALL_WINDOW = 1200;
export const FIRST_PLACE: Place = { end: GAP, foot: GAP };
/** How far one press of an arrow key moves it. */
export const STEP = 16;

const readPlace = Schema.decodeUnknownOption(Schema.fromJsonString(PlaceSchema));
/** The place the person left the view at, or the first one. */
export const keptPlace = (kept: string | null): Place =>
  Option.getOrElse(readPlace(kept), () => FIRST_PLACE);

const within = (value: number, most: number) => Math.max(GAP, Math.min(value, most - GAP));

/** The size of the frame of `picture` in `room`, in the picture's shape where the bar still fits. */
export function sizeIn({ width, start }: Room, picture: Size): Size {
  const most = width < SMALL_WINDOW ? SMALL_HEIGHT : MOST_HEIGHT;
  const shape = picture.width / picture.height;
  const wide = Math.max(LEAST_WIDTH, Math.min(FLOATING_WIDTH, most * shape));
  const fits = Math.min(wide, width - start - 2 * GAP);
  return { width: Math.round(fits), height: Math.round(Math.min(most, fits / shape)) };
}

/** `place` with the whole view, of the size `view`, in `room`. */
export const placeIn = (place: Place, room: Room, view: Size): Place => ({
  end: within(place.end, room.width - room.start - view.width),
  foot: within(place.foot, room.height - view.height),
});

/**
 * The room a page leaves at its foot, so its last lines scroll clear of a view of `height` over
 * them. None once the person moved the view up, off the page's foot.
 */
export const roomUnder = ({ foot }: Place, height: number): number =>
  foot > height ? 0 : foot + height + GAP;

/** `place` moved by `right` and `down` in the window's own pixels. */
export const movedBy = (place: Place, right: number, down: number, rtl: boolean): Place => ({
  end: place.end + (rtl ? right : -right),
  foot: place.foot - down,
});

/** How far an arrow key moves the view, right and down, or nothing for another key. */
export function stepOf(key: string): readonly [number, number] | undefined {
  const steps: Partial<Record<string, readonly [number, number]>> = {
    ArrowLeft: [-STEP, 0],
    ArrowRight: [STEP, 0],
    ArrowUp: [0, -STEP],
    ArrowDown: [0, STEP],
  };
  return steps[key];
}

/** Whose view shows, and those whose view the person closed. */
export interface Floats {
  readonly shown: string | undefined;
  readonly closed: readonly string[];
}

/**
 * The view as the agent works in `driving`. It keeps to one application for as long as the agent
 * works in it. Once closed it stays closed, also for those that start beside it, until the person
 * opens a closed one in the Workspace or the agent works only in others. Between two turns it works
 * in none.
 */
export function floats(
  driving: readonly string[],
  { shown, closed }: Floats,
  open: string | undefined,
): Floats {
  const opened = open !== undefined && closed.includes(open);
  const others = driving.length > 0 && !driving.some((id) => closed.includes(id));
  if (closed.length > 0 && !opened && !others) return { shown: undefined, closed };
  const again = opened ? driving.find((id) => id === open) : undefined;
  return { shown: again ?? driving.find((id) => id === shown) ?? driving[0], closed: [] };
}
