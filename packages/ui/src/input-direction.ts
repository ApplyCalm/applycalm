// Chromium puts the caret of an empty line on the left for dir="auto", also after a line of Arabic,
// so the field gets the direction of its first letter. A number or punctuation keeps the page's.
const STRONG = /[\p{Letter}\u061c\u200e\u200f]/u;
const RIGHT_TO_LEFT =
  /[\u0590-\u08ff\u200f\ufb1d-\ufdff\ufe70-\ufeff\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;

export function inputDirection(value: string): "ltr" | "rtl" | undefined {
  const [first] = STRONG.exec(value) ?? [];
  if (first === undefined) return undefined;
  return RIGHT_TO_LEFT.test(first) ? "rtl" : "ltr";
}
