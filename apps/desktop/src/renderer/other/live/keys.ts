// The keys of this computer's keyboard that go to the page on the other one. The rest type through a
// field of this page's own (PageField.tsx), or stay here.
import type { RemoteKey } from "@applycalm/core/phone-side/live/typed";

const KEYS: ReadonlyMap<string, RemoteKey> = new Map([
  ["Enter", "Enter"],
  ["Tab", "Tab"],
  ["ArrowUp", "ArrowUp"],
  ["ArrowDown", "ArrowDown"],
  ["ArrowLeft", "ArrowLeft"],
  ["ArrowRight", "ArrowRight"],
]);

/** A key as it was pressed, which the browser tells of. */
export interface Pressed {
  readonly key: string;
  readonly repeat: boolean;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

const withAnother = ({ ctrlKey, metaKey, altKey }: Pressed) => ctrlKey || metaKey || altKey;

/** The key that goes to the page, or undefined for one that does not. Shift and Tab leave the page,
 * as the other computer knows no way back to the field before. Shift and Enter writes a new line in
 * the field of this page, and as Enter alone it could send the form. */
export function keyOf(pressed: Pressed): RemoteKey | undefined {
  return withAnother(pressed) || pressed.shiftKey ? undefined : KEYS.get(pressed.key);
}

/** Whether this is no press of its own, as of Enter that is held down and could send the form once
 * the page before it is another one. */
export const heldOn = ({ key, repeat }: Pressed): boolean => repeat && key === "Enter";

/** How many rooms of the picture a key scrolls down. */
const ROOMS: ReadonlyMap<string, number> = new Map([
  ["PageDown", 0.9],
  ["PageUp", -0.9],
]);

export const roomsOf = (pressed: Pressed): number | undefined =>
  withAnother(pressed) ? undefined : ROOMS.get(pressed.key);
