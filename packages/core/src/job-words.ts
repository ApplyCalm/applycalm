// The few words a person limits a followed employer's jobs with, such as a role or a place
// (ARCHITECTURE §6.4).

const withoutArticle = (word: string): string => word.replace(/^ال(?=\p{L}{2})/u, "");

// Scripts that write no space between words, or join them into one, as Korean does.
const JOINED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

// The two marks of kana stay, as each makes another letter: ハ, バ and パ are three.
const MARKS = /(?![\u3099\u309A])\p{M}/gu;

/** The words of `text` as they compare: no marks, no letter case and no Arabic article. */
const wordsOf = (text: string): string[] =>
  text
    .normalize("NFKD")
    .replace(MARKS, "")
    .normalize("NFC")
    .toLowerCase()
    .split(/[\s()[\]/|:;,،、。・【】「」『』]+/u)
    .map(withoutArticle)
    .filter((word) => word !== "");

/** Whether `word` begins with `asked`, or a part of it after a dash does, or holds it unspaced. */
const begins = (word: string, asked: string): boolean =>
  [word, ...word.split(/\p{Pd}+/u).map(withoutArticle)].some((part) => part.startsWith(asked)) ||
  (JOINED.test(asked) && word.includes(asked));

/**
 * Whether a job is one the person's words ask for. Each word must begin a word of its title or its
 * place, and a comma starts another choice. No words ask for every job.
 */
export function matchesWords(
  job: { readonly title: string; readonly place: string },
  words: string,
): boolean {
  const choices = words
    .split(/[,،、，､]/u)
    .map(wordsOf)
    .filter((choice) => choice.length > 0);
  if (choices.length === 0) return true;
  const own = wordsOf(`${job.title} ${job.place}`);
  return choices.some((choice) => choice.every((asked) => own.some((word) => begins(word, asked))));
}
