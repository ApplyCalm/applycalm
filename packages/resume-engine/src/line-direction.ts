// The direction a line of a CV runs in, which the CV card and the printed page both read, so a
// line runs the same way on each (Next 343, Next 345).

type Direction = "ltr" | "rtl";

const LETTER = /\p{L}/gu;
// The blocks Unicode gives right-to-left letters: Hebrew to Arabic's extensions, which hold Syriac
// and Thaana too, their presentation forms, and the older scripts past the first plane.
export const RIGHT_TO_LEFT =
  /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;

/**
 * The direction a line of a CV runs in on a sheet that runs `sheet`. A line whose letters are all
 * of the other direction, such as an English line in an Arabic CV, takes that one. Any other keeps
 * the sheet's, so an Arabic line that starts with an English word still reads right to left.
 */
export function lineDirection(text: string, sheet: Direction): Direction {
  const letters = text.match(LETTER) ?? [];
  const rightToLeft = letters.filter((letter) => RIGHT_TO_LEFT.test(letter)).length;
  if (letters.length === 0 || (rightToLeft > 0 && rightToLeft < letters.length)) return sheet;
  return rightToLeft === 0 ? "ltr" : "rtl";
}
