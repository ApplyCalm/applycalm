// How the end-to-end tests read a saved CV back, as an application system reads it.
import assert from "node:assert/strict";

/** Every line in the text, in this order, however the reader broke or spaced them. */
export function assertInOrder(text: string, lines: readonly string[]): void {
  const flat = text.replace(/\s+/g, " ");
  let from = 0;
  for (const line of lines) {
    const at = flat.indexOf(line, from);
    assert.ok(at >= from, `"${line}" is missing or out of order`);
    from = at + line.length;
  }
}
