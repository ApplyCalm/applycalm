// Tells whether the guard can read what a field asks (ARCHITECTURE §4.4). Its word lists are finite
// and the languages of the world's forms are not, so a field asked in words that are not plainly
// English or Arabic takes nothing until the agent says in English what it asks. The guard then reads
// the page's words and the agent's, and either can only add a refusal.
import { isPart, onlyHow } from "../answer-words.ts";
import { DATE_FORM, isEnglish, isRead, WORDS, wordsOf } from "./english.ts";
import { isBrief, saysANumber } from "./private-words.ts";
import { isShortName } from "./sensitive.ts";

/** What tells what a field asks, as the read shows it. */
export interface AskedWords {
  readonly name: string;
  readonly role?: string;
  readonly groups?: readonly string[];
  readonly placeholder?: string;
  readonly beside?: string;
  /** The words inside a list with no name, which may be its name. */
  readonly inside?: readonly string[];
  /** The words the page wrote for it, which hold a name the read left out for its length. */
  readonly written?: readonly string[] | "unread";
}

// Words that only say that something is asked, which tell nothing of what.
const HOLLOW = new Set(
  "a an and answer answers box choose enter field fill for here in input one option optional or pick please provide question required response select text the this to type untitled value write your أجب إجابة إجابتك اختر اختياري أدخل ادخل اكتب الإجابة الرجاء سؤال مطلوب هنا يرجى".split(
    " ",
  ),
);

const setOf = (words: string): ReadonlySet<string> => new Set(words.trim().split(/\s+/));

// Words of the agent's that say no more of a field than that it is one, beside those above.
const VAGUE = setOf(`
  about above again any applicant applicants application asked asking asks at be been being below by
  can candidate candidates code codes content could data date day detail details do document
  documents does element entry form forms from has have he her his id identifier if info information
  into is it item its label line list month must my needed needs no not number numbers of official
  on one other others our page part person personal persons please private put reference request
  requested requests same says she so some something string such sure text than that their them then
  there these they thing things this those to unknown unsure up use user users value values wanted
  wants we what whatever which who whose will with word words year yes you
`);

/** Whether `means`, what the agent says a field asks, is plain English that says something of it. */
const saysWhat = (means: string): boolean =>
  isEnglish(means) && wordsOf(means).some((word) => !HOLLOW.has(word) && !VAGUE.has(word));

// Words a form heads its parts with, which put no question to the choices under them.
const HEADING = setOf(`
  about acknowledgement acknowledgements additional agreement agreements applicant application
  background basic compliance confirmation consent contact data declaration declarations detail
  details diversity education eligibility employment equal essential experience extra final form
  further general history identification info information job legal misc miscellaneous more notice
  opportunity other others page part personal policy preliminary privacy profile question
  questionnaire questions screening section self statement statements step supplemental
  supplementary survey terms voluntary work
`);
const isHeading = (text: string): boolean =>
  wordsOf(text).every((word) => HOLLOW.has(word) || HEADING.has(word));

const QUESTION_MARK = /[?\uFF1F\u061F\u037E\u055E\u1367]|\p{sc=Greek};/u;

/**
 * Whether the name of a choice is no answer but a question or a statement of its own, as "Avez-vous
 * un visa ?" is, which the group around it may add to and never answers for.
 */
function asksItself(name: string): boolean {
  if (QUESTION_MARK.test(name)) return true;
  const words = wordsOf(name);
  return !isBrief(name) && words.filter(isRead).length * 2 < words.length;
}

/**
 * Whether `text` tells what a field asks, and not only a part of the answer or how to give it. A
 * short name the guard cannot read whole, as "Number (…)" with another word in it, may tell it.
 */
export const tells = (text: string | undefined): text is string =>
  text !== undefined &&
  wordsOf(text).some((word) => !HOLLOW.has(word)) &&
  // Most words are read far sooner than a short name is looked for in them.
  !(isRead(text) && isShortName(text)) &&
  !saysANumber(text) &&
  !onlyHow(text) &&
  !(text.match(WORDS) ?? []).every((word) => isPart(word) || DATE_FORM.test(word));

// The short form of an answer in brackets, as in "English (ENG)".
const SHORT_FORM = /\(\p{Lu}{2,5}\)/gu;
// What names itself by its answer, so that its question is in the words around it.
const ANSWERS = new Set(
  "button checkbox menuitemcheckbox menuitemradio option radio switch".split(" "),
);

/** `tells`, which reads each text once, as a field's name often stands in several of its words. */
function tellsOnce(): typeof tells {
  const known = new Map<string | undefined, boolean>();
  return (text): text is string => {
    const told = known.get(text) ?? tells(text);
    known.set(text, told);
    return told;
  };
}

/** The words that say what `field` asks, or none when it shows nothing that says it. */
function askedWith(field: AskedWords): readonly string[] {
  const { name, role = "", placeholder, beside, inside = [], written } = field;
  const says = tellsOnce();
  const groups = (field.groups ?? []).filter(says);
  if (ANSWERS.has(role)) {
    const asked = groups.filter((group) => !isHeading(group));
    const around = asked.length > 0 ? asked : [[beside, name].find(says)].filter(says);
    const own = asksItself(name) ? [name] : [];
    return [...around, ...own].map((text) => text.replaceAll(SHORT_FORM, ""));
  }
  const hints = [placeholder, ...groups].filter(says);
  // The words beside a list that has a name may be the answer it shows.
  if (says(name)) return [name, ...(role === "combobox" ? [] : [beside]), ...hints].filter(says);
  const around = [beside, ...inside, ...hints].filter(says);
  return around.length > 0 || written === "unread" ? around : (written ?? []).filter(says);
}

/**
 * Whether the agent has still to say what `field` asks: its words are not plainly English or Arabic,
 * and `means` is not plain English, or says nothing of what a field asks.
 */
export const needsMeaning = (field: AskedWords, means: string | undefined): boolean =>
  !askedWith(field).every(isRead) && (means === undefined || !saysWhat(means));
