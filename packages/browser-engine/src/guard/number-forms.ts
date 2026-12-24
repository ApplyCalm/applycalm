// The short forms of a table's word for a number (languages/shape.ts). A form writes "Nº de cuenta"
// or "Kontonr." as often as the whole word, so each private phrase that holds one is read with all.
import { type LanguageWords, phrasesOf } from "./languages/shape.ts";
import { bent, inTables, type Phrase } from "./phrases.ts";

/** What fold.ts writes for "Nº", "№" and the like, in every language. */
const SIGN = "nr";
// A longer word is no short form, so it is not put at the end of another.
const SHORT = 3;

/** A table's words for a number, with the one its signs read as. */
export const numbersOf = (words: LanguageWords): Phrase[] =>
  bent(
    words,
    inTables([words], ({ numbers }) => `${numbers}, ${SIGN}`),
  );

/** `phrase` with the word for a number among its words written each of these ways. */
const apart = (phrase: string, numbers: readonly string[]): string[] => {
  const words = phrase.split(" ");
  const at = words.findIndex((word) => numbers.includes(word.replaceAll("*", "")));
  return at === -1 ? [] : numbers.map((number) => words.with(at, number).join(" "));
};

/** `phrase` with the word for a number its last word ends in, as "Kontonummer", written short. */
const glued = (phrase: string, numbers: readonly string[]): string[] => {
  const whole = phrase.replace(/\*$/, "");
  const end = numbers.find((number) => number.length > SHORT && whole.endsWith(number));
  const start = whole.slice(0, whole.length - (end?.length ?? 0));
  if (end === undefined || /(?:^|[\s=])$/.test(start)) return [];
  return numbers
    .filter((number) => number.length <= SHORT)
    .flatMap((number) => [`${start}${number}`, `${start} ${number}`]);
};

/** The private phrases of a table, each also with every other form of its word for a number. */
export function withNumberForms(words: LanguageWords): Phrase[] {
  const phrases = inTables([words], ({ personal }) => personal.join(","));
  if (words.unspaced === true) return bent(words, phrases);
  const numbers = phrasesOf(`${words.numbers}, ${SIGN}`).map((word) => word.replaceAll("*", ""));
  const forms = phrases.flatMap(({ text }) => [
    text,
    ...apart(text, numbers),
    ...glued(text, numbers),
  ]);
  return bent(
    words,
    [...new Set(forms)].map((text) => ({ text, unspaced: false })),
  );
}
