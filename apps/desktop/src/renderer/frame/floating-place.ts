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

/** T3 Code's default width and gap (previewMiniPlayerLayout.ts). */
export const FLOATING_WIDTH = 320;
const GAP = 12;
export const FIRST_PLACE: Place = { end: GAP, foot: GAP };
/** How far one press of an arrow key moves it. */
export const STEP = 16;

const readPlace = Schema.decodeUnknownOption(Schema.fromJsonString(PlaceSchema));
/** The place the person left the view at, or the first one. */
export const keptPlace = (kept: string | null): Place =>
  Option.getOrElse(readPlace(kept), () => FIRST_PLACE);

const within = (value: number, most: number) => Math.max(GAP, Math.min(value, most - GAP));

/** The view's width in `room`, which a narrow window makes smaller. */
export const widthIn = ({ width, start }: Room): number =>
  Math.min(FLOATING_WIDTH, width - start - 2 * GAP);

/** `place` with the whole view, of `height`, in `room`. */
export const placeIn = (place: Place, room: Room, height: number): Place => ({
  end: within(place.end, room.width - room.start - widthIn(room)),
  foot: within(place.foot, room.height - height),
});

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
