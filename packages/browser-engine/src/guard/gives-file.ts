// Tells a control that sends a file, as "Enviar CV" is on many forms, from one that sends the
// application, in every language that has a table (languages/). Only the rule for a file field reads
// it (files.ts): the agent may put the file in, and a press on such a button stays the person's.
import { type Folded, fold } from "./fold.ts";
import { LANGUAGES } from "./languages/all.ts";
import type { LanguageWords } from "./languages/shape.ts";
import { hasOnlyEnglish, isEnglishWord } from "./english.ts";
import { finderOf, followedLessOf, inTables, madeOf } from "./phrases.ts";
import { setOf, wordsOf } from "./words.ts";

// Two languages may share the words for "send" and "CV" and not the next one, so what is left is
// read in all of them.
const holdsMore = finderOf(
  inTables(LANGUAGES, ({ sends, applications, and }) =>
    [sends.replaceAll("=", ""), applications, and].join(","),
  ),
);
const IN_ENGLISH = setOf("submit submission apply application send form pay order");
// Danish and Norwegian say "send" too, beside words that English shares with them. Any other English
// word there makes the name English, whatever name of an employer stands among its words.
const SEND = "send";
const SHARED = setOf("send cv her for in");
// How many words may stand between the verb and the file, as in "Envie por favor seu currículo".
const BETWEEN = 3;

/** What finds in one language a file that is sent, and nothing else the control does. */
function readerOf(words: LanguageWords) {
  const listed = (...lists: readonly string[]) => inTables([words], () => lists.join(","));
  const [gives, files, joins] = [listed(words.gives ?? ""), listed(words.files), listed(words.and)];
  const { refuses, next, asking, before, parts, things } = words;
  const saysOwn = finderOf(listed(refuses, next));
  const lessFile = followedLessOf(joins, files, BETWEEN);
  const isAround = madeOf(listed(asking, before, parts, things));
  const verbFirst = followedLessOf(gives, files, BETWEEN);
  const verbLast = followedLessOf(files, gives, BETWEEN);
  const saysNoMore = (rest: Folded): boolean => {
    // "CV and letter" are two files, and "CV and" something else is one more thing it does.
    const less = lessFile(rest) ?? rest;
    return isEmpty(less) || isAround(less) || (!holdsMore(less) && !saysOwn(less));
  };
  return (text: Folded): boolean => {
    const first = verbFirst(text);
    if (first !== undefined) return saysNoMore(first);
    const last = verbLast(text);
    return last !== undefined && saysNoMore(last) && (isEmpty(last) || isAround(last));
  };
}

const isEmpty = ({ squashed }: Folded): boolean => squashed === "";
const READERS = LANGUAGES.filter(({ gives }) => gives !== undefined).map(readerOf);

/** Whether a control that says `words` sends a file and nothing else, in a language with a table. */
export function givesAFile(words: string): boolean {
  if (hasOnlyEnglish(words)) return false;
  const each = wordsOf(words);
  if (each.includes(SEND) && each.some((word) => isEnglishWord(word) && !SHARED.has(word)))
    return false;
  if (each.some((word, at) => at > 0 && IN_ENGLISH.has(word))) return false;
  const folded = fold(words);
  return READERS.some((givesIn) => givesIn(folded));
}
