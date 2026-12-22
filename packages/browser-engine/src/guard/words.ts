// How the guard reads the words of a button's name, in English and Arabic (ARCHITECTURE §4.4).

export const setOf = (words: string): ReadonlySet<string> => new Set(words.split(" "));

/** The words of `name` in small letters, Arabic with one form of each letter and no vowel marks. */
export const wordsOf = (name: string): readonly string[] =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(/[\p{Mn}ـ]/gu, "")
    .replaceAll(/[أإآٱ]/g, "ا")
    .replaceAll("ة", "ه")
    .replaceAll("ى", "ي")
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/** `word` without Arabic's "and" and "the", as in "ومتابعة" and "الإرسال". */
const formsOf = (word: string): readonly string[] => {
  const lessAnd = word.startsWith("و") ? word.slice(1) : word;
  return [word, lessAnd, lessAnd.startsWith("ال") ? lessAnd.slice(2) : lessAnd];
};

/** Whether `word` is one of `of`, with or without Arabic's "and" and "the". */
export const isOne = (word: string, of: ReadonlySet<string>): boolean =>
  formsOf(word).some((one) => of.has(one));
