import { COMPOSER_FIELD } from "./composer-send.ts";

/** Gives the message box the keys, with the caret after its last word and that word in view. */
export function focusFieldEnd(): void {
  const field = document.getElementById(COMPOSER_FIELD);
  if (!(field instanceof HTMLTextAreaElement)) return;
  field.focus({ preventScroll: true });
  field.setSelectionRange(field.value.length, field.value.length);
  field.scrollTop = field.scrollHeight;
}
