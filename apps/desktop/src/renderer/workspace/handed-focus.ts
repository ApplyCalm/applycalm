// The keyboard's focus as a stop button hands it to the message box. The second Enter of a quick
// pair, meant for that button, then lands in the box, and would send a draft the person still writes.
import { COMPOSER_FIELD } from "./composer-send.ts";
import { LANDED_MS } from "./stop-phase.ts";

let handedAt = Number.NEGATIVE_INFINITY;

/** Moves the focus from a stop button to its box's `field`. */
export function handFocus(field = COMPOSER_FIELD): void {
  handedAt = performance.now();
  document.getElementById(field)?.focus({ preventScroll: true });
}

/** Whether a stop button gave the field the focus a moment ago, so an Enter may be meant for it. */
export const justHanded = (): boolean => performance.now() - handedAt < LANDED_MS;
