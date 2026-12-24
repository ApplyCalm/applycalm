// Tells whether the guard can read what a field asks (ARCHITECTURE §4.4). Its word lists are finite
// and the languages of the world's forms are not, so a field asked in words that are not plainly
// English or Arabic takes nothing until the agent says in English what it asks. The guard then reads
// the page's words and the agent's, and either can only add a refusal.
import { isPart, onlyHow } from "../answer-words.ts";
import { ENGLISH_WORDS } from "./english-words.ts";
import { saysANumber } from "./private-words.ts";
import { isShortName } from "./sensitive.ts";

/** What tells what a field asks, as the read shows it. */
export interface AskedWords {
  readonly name: string;
  readonly role?: string;
  readonly groups?: readonly string[];
  readonly placeholder?: string;
  readonly beside?: string;
  /** The words the page wrote for it, which hold a name the read left out for its length. */
  readonly written?: readonly string[] | "unread";
}

// What an English word ends with that its entry in the list leaves out, and what it then ends with.
const ENDINGS: readonly (readonly [RegExp, string])[] = [
  [/ie[sd]$/, "y"],
  [/[sd]$/, ""],
  [/(?:e[sd]|ers?|ing|ly|ment)$/, ""],
  [/(?:ing|er|or)$/, "e"],
  [/(.)\1(?:ed|ing|er)$/, "$1"],
];
// A word of Arabic's own letters. Persian's, Urdu's and Kurdish's further letters are not among them.
const ARABIC = /^[\u0621-\u063A\u0641-\u064A]+$/;
const ARABIC_MARKS = /[\u064B-\u065F\u0670\u0640]/g;
const LONE_LETTER = /^[a-z]$/;
// A day, a month and a year as an English date's form writes them, which other languages share.
const DATE_FORM = /^(?:dd|mm|yy(?:yy)?)$/i;
// The dots of initials, as in "N.I.D.", which make one word.
const INITIALS = /(?<=(?<!\p{L})\p{L})\.(?=\p{L}(?!\p{L}))/gu;
const WORDS = /[\p{L}\p{M}]+/gu;
// An employer's name, as in "Why Orchard?", "at Orchard Lane" and "about Orchard". A title's "About
// Your" starts none.
const EMPLOYER =
  /(?<!\p{L})([Ww]hy|[Aa]t|[Aa]bout|[Jj]oin|[Jj]oining)(?: (?!(?:An?|His|Her|Its|My|Our|The|Their|This|Your) )\p{Lu}\p{Ll}[\p{L}\p{M}]*){1,3}/gu;
// Polish and Italian ask for a date with this word, and only English puts it among its own.
const DATA = "data";

// Two more words of the list, which the layout check would take for a style there.
const SIDES = /^(?:left|right)$/;

const isEnglishWord = (word: string): boolean =>
  ENGLISH_WORDS.has(word) ||
  SIDES.test(word) ||
  (word.length > 3 &&
    ENDINGS.some(([end, by]) => end.test(word) && ENGLISH_WORDS.has(word.replace(end, by))));

const wordsOf = (text: string): readonly string[] =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(/r[ée]sum[ée]/g, "resume")
    .replaceAll(ARABIC_MARKS, "")
    .replaceAll(INITIALS, "")
    .match(WORDS)
    ?.filter((word) => !LONE_LETTER.test(word)) ?? [];

/**
 * Whether `known` knows every word of `text`, but for an employer's name where English puts one. One
 * unknown word may be the one that says what is asked, as "kennitala" in "What is your kennitala?".
 */
function reads(text: string, known: (word: string) => boolean): boolean {
  const words = wordsOf(text.replaceAll(EMPLOYER, "$1"));
  return (
    words.length > 0 && words.every((word) => known(word) || (word === DATA && words.length > 2))
  );
}

// Persian and Urdu write a joiner inside words, and Arabic does not.
const JOINER = /[\u200C\u200D]/;

/** Whether `text` is plainly English or Arabic. */
export const isRead = (text: string): boolean =>
  !JOINER.test(text) && reads(text, (word) => isEnglishWord(word) || ARABIC.test(word));

/** Whether `text` is plainly English, as what the agent says of a field must be. */
export const isEnglish = (text: string): boolean => reads(text, isEnglishWord);

// Words that only say that something is asked, which tell nothing of what.
const HOLLOW = new Set(
  "a an and answer answers box choose enter field fill for here in input one option optional or pick please provide question required response select text the this to type untitled value write your أجب إجابة إجابتك اختر اختياري أدخل ادخل اكتب الإجابة الرجاء سؤال مطلوب هنا يرجى".split(
    " ",
  ),
);

/**
 * Whether `text` tells what a field asks, and not only a part of the answer or how to give it. A
 * short name the guard cannot read whole, as "Number (…)" with another word in it, may tell it.
 */
const tells = (text: string | undefined): text is string =>
  text !== undefined &&
  wordsOf(text).some((word) => !HOLLOW.has(word)) &&
  !(isShortName(text) && isRead(text)) &&
  !saysANumber(text) &&
  !onlyHow(text) &&
  !(text.match(WORDS) ?? []).every((word) => isPart(word) || DATE_FORM.test(word));

// The short form of an answer in brackets, as in "English (ENG)".
const SHORT_FORM = /\(\p{Lu}{2,5}\)/gu;
// What names itself by its answer, so that its question is in the words around it.
const ANSWERS = new Set(
  "button checkbox menuitemcheckbox menuitemradio option radio switch".split(" "),
);

/** The words that say what `field` asks, or none when it shows nothing that says it. */
function askedWith(field: AskedWords): readonly string[] {
  const { name, role = "", placeholder, beside, written } = field;
  const groups = (field.groups ?? []).filter(tells);
  if (ANSWERS.has(role)) {
    const around = groups.length > 0 ? groups : [[beside, name].find(tells)].filter(tells);
    return around.map((text) => text.replaceAll(SHORT_FORM, ""));
  }
  const hints = [placeholder, ...groups].filter(tells);
  // The words beside a list that has a name may be the answer it shows.
  if (tells(name)) return [name, ...(role === "combobox" ? [] : [beside]), ...hints].filter(tells);
  const around = [beside, ...hints].filter(tells);
  return around.length > 0 || written === "unread" ? around : (written ?? []).filter(tells);
}

/**
 * Whether the agent has still to say what `field` asks: its words are not plainly English or Arabic,
 * and `means` is not plain English.
 */
export const needsMeaning = (field: AskedWords, means: string | undefined): boolean =>
  !askedWith(field).every(isRead) && (means === undefined || !isEnglish(means));
