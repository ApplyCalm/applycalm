// A Latin "i" in a Cyrillic word of a field, where some keyboards give it for the "і" that looks the
// same, as in "Iм'я". The guard reads the word with its own letter, as the owner chose on 2026-12-25
// (ARCHITECTURE §4.4), and with "и" too. A change is the owner's to read (AGENTS.md, rule 28).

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

/** The letter a Latin "i" stands for: the one that looks the same, or the "и" of other languages. */
export type CyrillicI = "і" | "и";
const CAPITALS = { і: "І", и: "И" } as const;
const isCyrillic = (word: string): boolean =>
  LATIN_I.test(word) && ELSE_CYRILLIC.test(word) && PLAINLY_CYRILLIC.test(word);

/**
 * `text` with the Latin "i" of each Cyrillic word as the Cyrillic letter `own`. The guard reads a
 * field's words with each of the two, as "Дата рожденiя" is a birth date with "и" alone.
 */
export function readWith(text: string, own: CyrillicI = "і"): string {
  if (!LATIN_I.test(text)) return text;
  const written = (word: string) => word.replaceAll("i", own).replaceAll("I", CAPITALS[own]);
  return text
    .replaceAll(NAME, written)
    .replaceAll(WORD, (word) => (isCyrillic(word) ? written(word) : word));
}

/** `text` with the Latin "i" of each Cyrillic word as the letter that looks the same. */
export const withCyrillicI = (text: string): string => readWith(text);

/** The letters to read `texts` with: both where one holds a Latin "i" in a Cyrillic word. */
export const lettersFor = (texts: readonly string[]): readonly CyrillicI[] =>
  texts.some((text) => withCyrillicI(text) !== text) ? ["і", "и"] : ["і"];
