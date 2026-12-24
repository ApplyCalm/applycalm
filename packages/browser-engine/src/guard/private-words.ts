// Reads a field's words in every language that has a table (languages/), for a government ID, a
// date of birth, bank details, a password or a code (ARCHITECTURE §4.4). English and Arabic have
// rules of their own in sensitive.ts.
import { type Folded, fold, numberSigns } from "./fold.ts";
import { LANGUAGES } from "./languages/all.ts";
import { type LanguageWords, phrasesOf } from "./languages/shape.ts";
import { numbersOf, withNumberForms } from "./number-forms.ts";
import {
  bent,
  type Finder,
  finderOf,
  followedOf,
  inTables,
  isWhole,
  onlyOf,
  type Phrase,
} from "./phrases.ts";

const PERSONAL = LANGUAGES.flatMap(withNumberForms);
// An English form asks for another country's number too, as "Your DNI" and "Enter PIN" do.
const IN_ENGLISH = "please enter type provide your my the".split(" ");
const ASKING = [
  ...inTables(LANGUAGES, ({ asking }) => asking),
  ...IN_ENGLISH.map((text) => ({ text, unspaced: false })),
];
const NUMBERS = LANGUAGES.flatMap(numbersOf);
const documentsOf = (words: LanguageWords) =>
  bent(
    words,
    inTables([words], ({ documents }) => documents),
  );
const accountsOf = (words: LanguageWords) =>
  bent(
    words,
    inTables([words], ({ accounts }) => accounts),
  );
const DOCUMENTS = LANGUAGES.flatMap(documentsOf);
const ACCOUNTS = LANGUAGES.flatMap(accountsOf);

const holdsPersonal = finderOf(PERSONAL.filter((phrase) => !isWhole(phrase)));
const isPersonal = onlyOf(PERSONAL.filter(isWhole), ASKING);
const holdsDocument = finderOf(DOCUMENTS.filter((phrase) => !isWhole(phrase)));
const isDocument = onlyOf([...DOCUMENTS.filter(isWhole), ...ACCOUNTS], ASKING);
const isNumber = onlyOf(NUMBERS, ASKING);

/** What finds the number of a document in one language, on either side of the document's name. */
const NUMBERED = LANGUAGES.flatMap((words) => {
  const documents = documentsOf(words);
  const numbers = numbersOf(words);
  return [followedOf(documents, numbers, 3), followedOf(numbers, documents, 3)];
});

/**
 * What finds the number of an account or a card in one language. The words for these say other
 * things too, as Spanish "cuenta con" says "have", so a number after one must touch it.
 */
const OF_AN_ACCOUNT = LANGUAGES.flatMap((words) => {
  const accounts = accountsOf(words);
  const numbers = numbersOf(words);
  return [followedOf(accounts, numbers, 0), followedOf(numbers, accounts, 2)];
});
const holdsAccount = finderOf(ACCOUNTS);

// A longer text is a sentence, which no short name is the whole of.
const LONGEST = 80;
// English's words for a number, as in "DNI Number".
const ENGLISH_NUMBER = /^(?:numbers?|num|no|id)$/i;
const CAPITALS = new Set(LANGUAGES.flatMap(({ capitals }) => phrasesOf(capitals)));

/**
 * Whether `text` is one of the short names of a country's number, in capitals as the page wrote it,
 * with no other word than those that ask for it, as "DNI", "DNI/NIE" and "Nº de DNI" are.
 */
function isInCapitals(text: string): boolean {
  if (text.length > LONGEST) return false;
  const words = numberSigns(text)
    .replaceAll(/\([^()]*\)/g, " ")
    .replaceAll(/(?<=\p{Lu})\.(?=\p{Lu}|\s|$)/gu, "")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word !== "");
  if (!words.some((word) => CAPITALS.has(word))) return false;
  const others = words.filter((word) => !CAPITALS.has(word) && !ENGLISH_NUMBER.test(word));
  return others.length === 0 || isNumber(fold(`nr ${others.join(" ")}`));
}

/** Whether `text` holds the name of a document or an account that has a number, as "Reisepass". */
export const holdsADocument = (text: string): boolean => {
  const folded = fold(text);
  return holdsDocument(folded) || isDocument(folded);
};

/** Whether `text` says a number and nothing more, as "Nummer" does. */
export const saysANumber = (text: string): boolean => isNumber(fold(text));

const LATIN = /\p{sc=Latin}/u;
/** The phrases `of` gives for each table of a script beside Latin that puts spaces between words, read without them. */
const runTogether = (of: (words: LanguageWords) => readonly Phrase[]): Phrase[][] =>
  LANGUAGES.filter(({ unspaced }) => unspaced !== true).map((words) =>
    of(words)
      .filter((phrase) => !isWhole(phrase) && !LATIN.test(phrase.text))
      .map((phrase) => ({ ...phrase, text: phrase.text.replaceAll("*", ""), unspaced: true })),
  );
/** What finds a private phrase in such words, or a document's or an account's with its number. */
function runTogetherFinders(): readonly Finder[] {
  const numbers = runTogether(numbersOf);
  const numbered = runTogether((words) => [...documentsOf(words), ...accountsOf(words)]).flatMap(
    (named, at) => {
      const theirs = numbers[at] ?? [];
      return [followedOf(named, theirs, 3), followedOf(theirs, named, 3)];
    },
  );
  return [finderOf(runTogether(withNumberForms).flat()), ...numbered];
}
let inRunTogether: readonly Finder[] | undefined;
// A letter Arabic's script has for a language with no table, as Kurdish and Pashto are, and
// Marathi's own letter of Hindi's script.
const NO_TABLE =
  /(?![\u0621-\u064A\u0671\u0679\u067E\u0686\u0688\u0691\u0698\u06A9\u06AF\u06BA\u06BE\u06C0-\u06C3\u06CC\u06D2\u06D3])(?=\p{sc=Arabic})\p{L}|\u0933/u;

/**
 * Whether `text`, whose words a joiner or a second script runs together, may name one of these where
 * no word of it does by itself, or is in a language no table reads.
 */
export function mayName(text: string): boolean {
  if (NO_TABLE.test(text.normalize("NFKC"))) return true;
  // Few texts need them, so they are made at the first that does.
  inRunTogether ??= runTogetherFinders();
  const folded = fold(text);
  return inRunTogether.some((found) => found(folded));
}

const numbersADocument = (text: Folded): boolean =>
  (holdsDocument(text) && NUMBERED.some((found) => found(text))) ||
  (holdsAccount(text) && OF_AN_ACCOUNT.some((found) => found(text)));

/** Whether `text` asks for one of these. A name that counts only whole does so when `whole` is set. */
export function asksInTables(text: string, whole: boolean): boolean {
  const folded = fold(text);
  return (
    holdsPersonal(folded) ||
    numbersADocument(folded) ||
    (whole && (isPersonal(folded) || isInCapitals(text)))
  );
}

// A text area's placeholder may tell what not to write, so it names the field only when it is short.
const SHORT_WORDS = 4;
const SHORT_RUN = 12;
/** A letter of a script whose languages write words without spaces, or long ones. */
export const UNSPACED = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}]/u;

/** Whether `text` is short enough to be a field's name. */
export const isBrief = (text: string): boolean =>
  text.trim().split(/\s+/).length <= SHORT_WORDS &&
  (!UNSPACED.test(text) || Array.from(text.trim()).length <= SHORT_RUN);
