import { COMPOSER_FIELD } from "./composer-send.ts";

/** Gives a box's field the keys, with the caret after its last word and that word in view. */
export function focusFieldEnd(id = COMPOSER_FIELD): void {
  const field = document.getElementById(id);
  if (!(field instanceof HTMLTextAreaElement)) return;
  field.focus({ preventScroll: true });
  field.setSelectionRange(field.value.length, field.value.length);
  field.scrollTop = field.scrollHeight;
}
