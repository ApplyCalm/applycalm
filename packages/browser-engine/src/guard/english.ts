// Tells plain English and Arabic from any other language's words, for the guard (ARCHITECTURE §4.4).
import { ENGLISH_WORDS } from "./english-words.ts";

// What an English word ends with that its entry in the list leaves out, and what it then ends with.
const ENDINGS: readonly (readonly [RegExp, string])[] = [
  [/ie[sd]$/, "y"],
  [/[sd]$/, ""],
  [/(?:e[sd]|ers?|ing|ly|ment)$/, ""],
  [/(?:ing|er|or)$/, "e"],
  [/(.)\1(?:ed|ing|er)$/, "$1"],
];
// A word of Arabic's own letters. Persian's, Urdu's and Kurdish's further letters are not among them.
const ARABIC = /^[\u0621-\u063A\u0641-\u064A]+$/;
const ARABIC_MARKS = /[\u064B-\u065F\u0670\u0640]/g;
const LONE_LETTER = /^[a-z]$/;
/** A day, a month and a year as an English date's form writes them, which other languages share. */
export const DATE_FORM = /^(?:dd|mm|yy(?:yy)?)$/i;
// The dots of initials, as in "N.I.D.", which make one word.
const INITIALS = /(?<=(?<!\p{L})\p{L})\.(?=\p{L}(?!\p{L}))/gu;
/** Each word of a text. */
export const WORDS = /[\p{L}\p{M}]+/gu;
// An employer's name, as in "Why Orchard?", "at Orchard Lane" and "about Orchard". A title's "About
// Your" starts none.
const EMPLOYER =
  /(?<!\p{L})([Ww]hy|[Aa]t|[Aa]bout|[Jj]oin|[Jj]oining)(?: (?!(?:An?|His|Her|Its|My|Our|The|Their|This|Your) )\p{Lu}\p{Ll}[\p{L}\p{M}]*){1,3}/gu;
// Polish and Italian ask for a date with this word, and only English puts it among its own.
const DATA = "data";

// Two more words of the list, which the layout check would take for a style there.
const SIDES = /^(?:left|right)$/;

/** Whether `word`, in lower case, is English. */
export const isEnglishWord = (word: string): boolean =>
  ENGLISH_WORDS.has(word) ||
  SIDES.test(word) ||
  (word.length > 3 &&
    ENDINGS.some(([end, by]) => end.test(word) && ENGLISH_WORDS.has(word.replace(end, by))));

/** The words of `text` in lower case, a letter that stands alone left out. */
export const wordsOf = (text: string): readonly string[] =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(/r[ée]sum[ée]/g, "resume")
    .replaceAll(ARABIC_MARKS, "")
    .replaceAll(INITIALS, "")
    .match(WORDS)
    ?.filter((word) => !LONE_LETTER.test(word)) ?? [];

/**
 * Whether `known` knows every word of `text`, but for an employer's name where English puts one. One
 * unknown word may be the one that says what is asked, as "kennitala" in "What is your kennitala?".
 */
function reads(text: string, known: (word: string) => boolean): boolean {
  const words = wordsOf(text.replaceAll(EMPLOYER, "$1"));
  return (
    words.length > 0 && words.every((word) => known(word) || (word === DATA && words.length > 2))
  );
}

// Persian and Urdu write a joiner inside words, and Arabic does not.
const JOINER = /[\u200C\u200D]/;

/** Whether `text` is plainly English or Arabic. */
export const isRead = (text: string): boolean =>
  !JOINER.test(text) && reads(text, (word) => isEnglishWord(word) || ARABIC.test(word));

/** Whether `text` is plainly English, as what the agent says of a field must be. */
export const isEnglish = (text: string): boolean => reads(text, isEnglishWord);

// French "valider" would be an English word by its ending, so only a plural counts beside the list.
const isListed = (word: string): boolean =>
  ENGLISH_WORDS.has(word) || SIDES.test(word) || ENGLISH_WORDS.has(word.replace(/s$/, ""));

/** Whether `text` holds English words and no other, an employer's name among the others. */
export function hasOnlyEnglish(text: string): boolean {
  const words = text.normalize("NFKC").toLowerCase().match(WORDS) ?? [];
  return words.length > 0 && words.every(isListed);
}
