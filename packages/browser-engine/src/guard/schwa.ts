// Azerbaijani's "ə", which its forms write in most of their words. The guard takes it for a letter
// like any other, as the owner chose on 2027-01-02, and reads it as an "e" (fold.ts). In an English
// word it stands in for a vowel, as in "Pəssport", so such a word is an odd one (odd.ts). A change
// here is the owner's to read line by line (AGENTS.md, rule 28).
import { foldedWords } from "./fold.ts";

const SCHWA = /[əƏ]/;
const WORD = /[\p{L}\p{M}]+/gu;
const VOWELS = "aeiou";
/** English words of the fields that only the person fills. */
const THEIRS =
  "passport password passcode passphrase secret security social identity identification national licence license document permit visa residence birth birthday birthdate birthplace born date bank banking account card credit debit routing iban swift number code".split(
    " ",
  );

/** Whether `word`, an "ə" in it read as an "e", is `theirs` with another vowel for an "e" or more. */
const standsFor = (word: string, theirs: string): boolean =>
  word.length === theirs.length &&
  Array.from(word).every(
    (letter, at) => letter === theirs[at] || (letter === "e" && VOWELS.includes(theirs.charAt(at))),
  );

/** Whether a word of `text` holds an "ə" in place of a vowel of an English word of such a field. */
export const hidesAWord = (text: string): boolean =>
  SCHWA.test(text) &&
  (text.match(WORD) ?? [])
    .filter((word) => SCHWA.test(word))
    .map(foldedWords)
    .some((word) =>
      THEIRS.some((theirs) => standsFor(word, theirs) || standsFor(word, `${theirs}s`)),
    );
