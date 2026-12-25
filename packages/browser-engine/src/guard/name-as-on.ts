// A name asked for as it is on an ID, as "Full name (as on ID card)" is, asks for the name and for
// nothing the ID says besides. So the agent fills it, as the owner chose on 2026-12-25, and an
// address, a birth name, a number and a date "as on the ID" stay the person's (ARCHITECTURE §4.4).
// A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { fold, foldedWords } from "./fold.ts";
import { LANGUAGES } from "./languages/all.ts";
import { phrasesOf } from "./languages/shape.ts";
import { AS, AS_AFTER, RUN_AS_AFTER } from "./mention-words.ts";
import {
  DOCUMENTS,
  NAMES,
  RUN_DOCUMENTS,
  RUN_LIKE,
  RUN_NAMES,
  RUN_SAME,
  RUN_SHOWN,
  RUN_WITH,
  SHOWN,
} from "./name-as-on-words.ts";
import { endOf, inTables, onlyOf, startOf } from "./phrases.ts";
import { UNSPACED } from "./private-words.ts";
import { isSensitive } from "./sensitive.ts";

const phrases = (lists: readonly string[], unspaced = false) =>
  lists.flatMap(phrasesOf).map((text) => ({ text, unspaced }));

const names = (lists: readonly string[]) => new Set(lists.flatMap(phrasesOf).map(foldedWords));
const [SPACED_NAMES, UNSPACED_NAMES] = [names(NAMES), names(RUN_NAMES)];
const isName = (words: string): boolean => {
  const folded = foldedWords(words);
  return SPACED_NAMES.has(folded) || UNSPACED_NAMES.has(folded.replaceAll(" ", ""));
};

const startsAs = startOf([...phrases(AS), ...phrases(RUN_LIKE, true)], []);
const startsWith = startOf(phrases(RUN_WITH, true), []);
const endsSame = endOf(phrases(RUN_SAME, true));
const endsAs = endOf([...phrases(AS_AFTER), ...phrases(RUN_AS_AFTER, true)]);
// More words than any such tail has.
const MOST_WORDS = 12;
const isOnlyDocument = onlyOf(
  [
    ...inTables(LANGUAGES, ({ documents }) => documents),
    ...phrases(DOCUMENTS),
    ...phrases(RUN_DOCUMENTS, true),
  ],
  [
    ...phrases([...AS, ...AS_AFTER, ...SHOWN]),
    ...phrases([...RUN_LIKE, ...RUN_WITH, ...RUN_SAME, ...RUN_AS_AFTER, ...RUN_SHOWN], true),
  ],
  MOST_WORDS,
);

/** Whether `tail` says that something is as on an identity document, and says nothing else. */
function isAsOn(tail: string): boolean {
  const folded = fold(tail);
  const isAs = startsAs(folded) || endsAs(folded) || (startsWith(folded) && endsSame(folded));
  return isAs && isOnlyDocument(folded);
}

// A longer text is a sentence.
const LONGEST = 120;
// What a page puts at the end of a required field's name.
const END = /[\s*✱:：]+$/u;
const IN_BRACKETS = /^([^()[\]（）［］]+)[([（［]([^()[\]（）［］]+)[)\]）］]$/u;

/** The places `text` may end its first part at: each space, and each letter where a language has none. */
function* partsOf(text: string): Generator<readonly [head: string, tail: string]> {
  const bracketed = IN_BRACKETS.exec(text);
  if (bracketed !== null) yield [bracketed[1] ?? "", bracketed[2] ?? ""];
  if (/[()[\]（）［］]/u.test(text)) return;
  const isRun = UNSPACED.test(text);
  for (let at = 1; at < text.length; at += 1)
    if (isRun || text.charAt(at) === " ") yield [text.slice(0, at), text.slice(at)];
}

/**
 * The name `text` asks for, as "Full name" is of "Full name (as on ID card)", where the guard takes
 * the ID's own words for a private question. Nothing where `text` asks for anything else.
 */
export function nameAsOn(text: string): string | undefined {
  const words = text.replace(END, "").trim();
  if (words.length > LONGEST || !isSensitive({ name: text })) return undefined;
  for (const [head, tail] of partsOf(words)) if (isName(head) && isAsOn(tail)) return head.trim();
  return undefined;
}
