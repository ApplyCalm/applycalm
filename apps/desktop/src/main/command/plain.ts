// Text for a terminal. Names and questions come from sites, and a terminal acts on control codes in
// what it prints, so none of them gets through.
import type { Language } from "../../shared/languages.ts";

const UNSEEN = /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/gu;
/** The most characters of a text from a page, so none fills the screen. */
const LONGEST = 200;

// The marks that keep a text's direction to itself (Unicode's first strong isolate and its end).
const [APART, END] = [String.fromCodePoint(0x2068), String.fromCodePoint(0x2069)];
const RIGHT_TO_LEFT = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;
const LEFT_TO_RIGHT =
  /[\p{L}--[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]]/v;

/**
 * `text` as one part of a line in `language`. One that reads the other way is set apart, so the
 * words beside it keep their places. A terminal that knows no such marks shows nothing for them.
 */
export function inLine(text: string, language: Language, longest = LONGEST): string {
  const letters = Array.from(text.replace(UNSEEN, " ").replace(/\s+/gu, " ").trim());
  const line =
    letters.length > longest ? `${letters.slice(0, longest - 1).join("")}…` : letters.join("");
  const other = language === "ar" ? LEFT_TO_RIGHT : RIGHT_TO_LEFT;
  return other.test(line) ? `${APART}${line}${END}` : line;
}

const escaped = (character: string): string =>
  `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`;

/** `value` as JSON for a program, with every character a terminal would act on written as its code. */
export const asJson = (value: unknown): string =>
  JSON.stringify(value, null, 2)
    .split("\n")
    .map((line) => line.replace(UNSEEN, escaped))
    .join("\n");
