// Reads a button's name in every language that has a table (languages/): whether it goes a step on,
// and whether it sends (ARCHITECTURE §4.4). English and Arabic are in steps.ts and sends.ts.
import { fold } from "./fold.ts";
import { LANGUAGES } from "./languages/all.ts";
import { endOf, finderOf, followedOf, inTables, isWhole, onlyOf, startOf } from "./phrases.ts";

const SENDS = inTables(LANGUAGES, ({ sends }) => sends);
const BEFORE = inTables(LANGUAGES, ({ before }) => before);
const NEXT = inTables(LANGUAGES, ({ next }) => next);

const holdsSending = finderOf(SENDS.filter((phrase) => !isWhole(phrase)));
const isSending = onlyOf(SENDS.filter(isWhole), []);
const holdsRefused = finderOf(inTables(LANGUAGES, ({ refuses }) => refuses));
const goesOn = startOf(NEXT, BEFORE);
const adds = startOf(
  inTables(LANGUAGES, ({ add }) => add),
  BEFORE,
);
const addsLast = endOf(inTables(LANGUAGES, ({ addLast }) => addLast));
// Finnish writes "ja" for "and", which is "yes" in German, so a word that joins saves nothing.
const JOINING = inTables(LANGUAGES, ({ and }) => and);
const joins = new Set(JOINING.map(({ text }) => text));
const onlySaves = onlyOf(
  BEFORE.filter(({ text }) => !joins.has(text)),
  JOINING,
);
const startsSending = startOf(SENDS, BEFORE);
const endsSending = endOf(SENDS);
const sendsToo = followedOf(JOINING, SENDS, 2);

const says = (name: string) => {
  const folded = fold(name);
  return { folded, sending: holdsSending(folded) || isSending(folded) };
};

/** Whether a button named `name` sends, signs in, agrees, pays or opens a file, in any table. */
export function isRefused(name: string): boolean {
  const { folded, sending } = says(name);
  return sending || holdsRefused(folded);
}

/** Whether a button named `name` goes to the next step or adds a part to the form. */
export function stepsOn(name: string): boolean {
  const folded = fold(name);
  return goesOn(folded) || adds(folded) || addsLast(folded);
}

// A box's or an option's name of more words may agree to a sending in a sentence.
const FEW_WORDS = 2;
const SHORT_RUN = 8;

/** Whether `name` is one or two words, or as short in a language that writes no spaces. */
const isShort = (name: string): boolean =>
  name.trim().split(/\s+/).length <= FEW_WORDS &&
  (/^[\p{sc=Latin}\p{sc=Cyrillic}\p{P}\s]*$/u.test(name) || name.trim().length <= SHORT_RUN);

/** Whether a control of `role` named `name` sends or moves an application on. */
export function sendsOrMoves(name: string, role: string): boolean {
  const { folded, sending } = says(name);
  if (role !== "button")
    return isShort(name) && (startsSending(folded) || endsSending(folded) || isSending(folded));
  return sending || goesOn(folded) || onlySaves(folded);
}

/** Whether a control that says `words` sends, by itself or after what else it does. */
export function sendsAsWell(words: string): boolean {
  const folded = fold(words);
  if (sendsToo(folded) || startsSending(folded) || isSending(folded)) return true;
  return isShort(words) && endsSending(folded);
}
