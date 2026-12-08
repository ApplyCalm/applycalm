// The state of the browser's More menu, and of the still picture of the page that lies under it
// (DESIGN.md, the browser pane).

/**
 * How long the picture stays over the page after a press of the pointer closed the menu. It is the
 * usual longest gap of a double click, whose second press would else land on the live page.
 */
export const HOLD_MS = 500;

/** The page as it was drawn when the menu opened. */
export interface Still {
  /** The picture, as an image's address. */
  readonly src: string;
  /** The tab on show when it was asked for. */
  readonly tab: string;
}

export interface MoreState {
  readonly open: boolean;
  readonly still: Still | undefined;
  /** A press closed the menu, and the native view stays away for the hold. */
  readonly held: boolean;
}

export const CLOSED: MoreState = { open: false, still: undefined, held: false };

/** Whether the native view stands down: under the open menu, and for the hold after it. */
export const covers = (more: MoreState): boolean => more.open || more.held;

/** The menu opens over `still`, or over nothing when the tab had no picture to give. */
export const opened = (still: Still | undefined): MoreState => ({
  open: true,
  still,
  held: false,
});

/**
 * The menu closed, by a press of the pointer or by a key. Only the first word of a close counts,
 * so one said again for another reason ends no hold.
 */
export const closed = (now: MoreState, byPress: boolean): MoreState =>
  now.open ? { ...now, open: false, held: byPress } : now;

/** The hold is over, so the native view comes back. */
export const released = (now: MoreState): MoreState => (now.held ? { ...now, held: false } : now);

/** The native view lies over the page again, so the picture under it is dropped. */
export const placedBack = (now: MoreState): MoreState => (covers(now) ? now : CLOSED);

/** The picture to draw, which is none once the tab shows another page than the picture's. */
export const stillFor = (more: MoreState, tab: string): string | undefined =>
  more.still?.tab === tab ? more.still.src : undefined;

/** The event that closed the menu, as far as this reads it. */
interface Closing {
  readonly type: string;
  /** How many presses a click counts, which is none for a click a key made. */
  readonly detail?: number;
}

/** Whether a press of the pointer closed the menu. */
export function pressed(event: Closing | undefined): boolean {
  if (event === undefined) return false;
  if (event.type === "click") return (event.detail ?? 0) > 0;
  return event.type.startsWith("pointer") || event.type.startsWith("mouse");
}
