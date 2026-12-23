// Reads a field's words in every language that has a table (languages/), for a government ID, a
// date of birth, bank details, a password or a code (ARCHITECTURE §4.4). English and Arabic have
// rules of their own in sensitive.ts.
import { type Folded, fold, numberSigns } from "./fold.ts";
import { LANGUAGES } from "./languages/all.ts";
import { phrasesOf } from "./languages/shape.ts";
import { numbersOf, withNumberForms } from "./number-forms.ts";
import { finderOf, followedOf, inTables, isWhole, onlyOf } from "./phrases.ts";

const PERSONAL = LANGUAGES.flatMap(withNumberForms);
const ASKING = inTables(LANGUAGES, ({ asking }) => asking);
const NUMBERS = LANGUAGES.flatMap(numbersOf);
const DOCUMENTS = inTables(LANGUAGES, ({ documents }) => documents);
const ACCOUNTS = inTables(LANGUAGES, ({ accounts }) => accounts);

const holdsPersonal = finderOf(PERSONAL.filter((phrase) => !isWhole(phrase)));
const isPersonal = onlyOf(PERSONAL.filter(isWhole), ASKING);
const holdsDocument = finderOf(DOCUMENTS.filter((phrase) => !isWhole(phrase)));
const isDocument = onlyOf([...DOCUMENTS.filter(isWhole), ...ACCOUNTS], ASKING);
const isNumber = onlyOf(NUMBERS, ASKING);
const ANSWERING = inTables(LANGUAGES, ({ answering }) => answering);
const isHow = onlyOf(ANSWERING, ASKING);
const isPart = onlyOf(
  [...NUMBERS, ...inTables(LANGUAGES, ({ parts }) => parts), ...ANSWERING],
  ASKING,
);

/** What finds the number of a document in one language, on either side of the document's name. */
const NUMBERED = LANGUAGES.flatMap((words) => {
  const documents = inTables([words], (of) => of.documents);
  const numbers = numbersOf(words);
  return [followedOf(documents, numbers, 3), followedOf(numbers, documents, 3)];
});

/**
 * What finds the number of an account or a card in one language. The words for these say other
 * things too, as Spanish "cuenta con" says "have", so a number after one must touch it.
 */
const OF_AN_ACCOUNT = LANGUAGES.flatMap((words) => {
  const accounts = inTables([words], (of) => of.accounts);
  const numbers = numbersOf(words);
  return [followedOf(accounts, numbers, 0), followedOf(numbers, accounts, 2)];
});
const holdsAccount = finderOf(ACCOUNTS);

// A longer text is a sentence, which no short name is the whole of.
const LONGEST = 80;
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
  const others = words.filter((word) => !CAPITALS.has(word));
  if (others.length === words.length) return false;
  return others.length === 0 || isNumber(fold(`nr ${others.join(" ")}`));
}

/** Whether `text` holds the name of a document or an account that has a number, as "Reisepass". */
export const holdsADocument = (text: string): boolean => {
  const folded = fold(text);
  return holdsDocument(folded) || isDocument(folded);
};

/** Whether `text` says a number and nothing more, as "Nummer" does. */
export const saysANumber = (text: string): boolean => isNumber(fold(text));

/** Whether `text` says only how to answer, as "Bitte auswählen" does. */
export const saysHow = (text: string): boolean => isHow(fold(text));

/** Whether `text` says only a part of an answer or how to answer, as "Monat" and "Auswählen" do. */
export const saysOnlyAPart = (text: string): boolean => isPart(fold(text));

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
