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
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

const withAnother = ({ ctrlKey, metaKey, altKey }: Pressed) => ctrlKey || metaKey || altKey;

/** The key that goes to the page, or undefined for one that does not. Shift and Tab leave the page,
 * as the other computer knows no way back to the field before. */
export function keyOf(pressed: Pressed): RemoteKey | undefined {
  if (withAnother(pressed) || (pressed.shiftKey && pressed.key !== "Enter")) return undefined;
  return KEYS.get(pressed.key);
}

/** How many rooms of the picture a key scrolls down. */
const ROOMS: ReadonlyMap<string, number> = new Map([
  ["PageDown", 0.9],
  ["PageUp", -0.9],
]);

export const roomsOf = (pressed: Pressed): number | undefined =>
  withAnother(pressed) ? undefined : ROOMS.get(pressed.key);
