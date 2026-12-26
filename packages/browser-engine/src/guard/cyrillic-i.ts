// A Latin "i" in a Ukrainian or Belarusian word, where some keyboards give it for the "і" that looks
// the same, as in "Iм'я". The guard reads the word with its own letter, as the owner chose on
// 2026-12-25, and then by every rule there is (ARCHITECTURE §4.4). A change here is the owner's to
// read line by line (AGENTS.md, rule 28).

const WORD = /[\p{L}\p{M}]+/gu;
const LATIN_I = /[iI]/;
// No other Latin letter, and no mark on the "i", which makes another letter of it.
const ELSE_CYRILLIC = /^(?:[iI](?!\p{M})|\p{sc=Cyrillic}|\p{M})+$/u;
// The letters no reader takes for a Latin one, so a word with one of them is Cyrillic. "ВIС" has none
// and may be read "BIC". A letter left out here only leaves its word to the person.
const PLAINLY_CYRILLIC = /[ГҐДЖЗИЙПФЦЧШЩЭЯджзлмцчщэюя]/u;

// "Iм'я", the Ukrainian for "name", whose apostrophe parts it into two words. In capitals neither of
// them says enough.
const NAME = /(?<![\p{L}\p{M}])[iI](?=[мМ]['’][яЯ](?![\p{L}\p{M}]))/gu;

const cyrillicOf = (letters: string) => letters.replaceAll("i", "і").replaceAll("I", "І");
const isCyrillic = (word: string): boolean =>
  LATIN_I.test(word) && ELSE_CYRILLIC.test(word) && PLAINLY_CYRILLIC.test(word);

/** `text` with the Latin "i" of each Cyrillic word as the Cyrillic letter. */
export const withCyrillicI = (text: string): string =>
  LATIN_I.test(text)
    ? text
        .replaceAll(NAME, cyrillicOf)
        .replaceAll(WORD, (word) => (isCyrillic(word) ? cyrillicOf(word) : word))
    : text;
