// The direction a line of a CV runs in, which the CV card and the printed page both read, so a
// line runs the same way on each (Next 343, Next 345).

type Direction = "ltr" | "rtl";

const LETTER = /\p{L}/gu;
const RIGHT_TO_LEFT = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;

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
