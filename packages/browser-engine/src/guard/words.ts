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

/**
 * `word` without the small words Arabic writes as one with it: "and", "to", "with" and "the", as in
 * "ومتابعة", "لتقديم", "بحساب", "الإرسال" and "للدفع".
 */
const formsOf = (word: string): readonly string[] => {
  const lessAnd = word.startsWith("و") ? word.slice(1) : word;
  const lessTo = /^[لب]/.test(lessAnd) ? lessAnd.slice(1) : lessAnd;
  // "To the" is written "لل", with the first letter of "the" left out.
  const bare = [lessAnd, lessTo].map((one) => one.replace(/^(?:ال|لل)/, ""));
  return [word, lessAnd, lessTo, ...bare];
};

/** Whether `word` is one of `of`, with or without the small words Arabic writes as one with it. */
export const isOne = (word: string, of: ReadonlySet<string>): boolean =>
  formsOf(word).some((one) => of.has(one));
