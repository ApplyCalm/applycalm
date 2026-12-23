// Reads a button's name in every language that has a table (languages/): whether it goes a step on,
// and whether it sends (ARCHITECTURE §4.4). English and Arabic are in steps.ts and sends.ts.
import { fold, type Folded } from "./fold.ts";
import { LANGUAGES } from "./languages/all.ts";
import { endOf, finderOf, followedOf, inTables, isWhole, onlyOf, startOf } from "./phrases.ts";
import { UNSPACED } from "./private-words.ts";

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

// A box's or an option's name of more words may agree to a sending in a sentence. A verb of two
// words, as Hindi, Bengali and Urdu write "submit", leaves one for what is sent.
const FEW_WORDS = 2;
const FEW_WITH_PARTS = 3;
const OF_FEW = /^[\p{sc=Latin}\p{sc=Cyrillic}\p{P}\s]*$/u;
// As many letters in a language that writes no spaces. A sentence of Japanese's ends in its verb, so
// what ends in a sending may be longer, and so are Thai's words.
const SHORT_RUN = 8;
const LONGER_RUN = 14;

/** Whether `name` is a few words, or as short as `run` letters in a language without spaces. */
const isShort = (name: string, run: number): boolean =>
  name.trim().split(/\s+/).length <= (OF_FEW.test(name) ? FEW_WORDS : FEW_WITH_PARTS) &&
  (!UNSPACED.test(name) || name.trim().length <= run);

/** Whether a short `name` starts or ends with a sending, or is one. */
const isShortSending = (name: string, folded: Folded): boolean =>
  (isShort(name, /\p{sc=Thai}/u.test(name) ? LONGER_RUN : SHORT_RUN) && startsSending(folded)) ||
  (isShort(name, LONGER_RUN) && endsSending(folded)) ||
  isSending(folded);

/** Whether a control of `role` named `name` sends or moves an application on. */
export function sendsOrMoves(name: string, role: string): boolean {
  const { folded, sending } = says(name);
  if (role !== "button") return isShortSending(name, folded);
  return sending || goesOn(folded) || onlySaves(folded);
}

/** Whether a control that says `words` sends, by itself or after what else it does. */
export function sendsAsWell(words: string): boolean {
  const folded = fold(words);
  if (sendsToo(folded) || startsSending(folded) || isSending(folded)) return true;
  return isShort(words, SHORT_RUN) && endsSending(folded);
}
