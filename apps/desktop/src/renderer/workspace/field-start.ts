// Backspace at the start of a message field, which takes away what stands before the words there, as
// the model or the application the person named.

interface Press {
  readonly key: string;
  readonly keyCode: number;
  readonly nativeEvent: { readonly isComposing: boolean };
  readonly currentTarget: { readonly selectionStart: number; readonly selectionEnd: number };
}

/**
 * Whether the key takes away what stands before the words, as it would a word there. A key of an
 * input method, which can come with the code 229 alone, is for the word it composes.
 */
export function erasesBefore({ key, keyCode, nativeEvent, currentTarget }: Press): boolean {
  const { selectionStart, selectionEnd } = currentTarget;
  const composes = nativeEvent.isComposing || keyCode === 229;
  return key === "Backspace" && !composes && selectionStart === 0 && selectionEnd === 0;
}
