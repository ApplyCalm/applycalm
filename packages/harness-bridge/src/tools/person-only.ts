// Whether a question of ac_ask_user, or its draft, holds words that name a field only the person
// fills, read as the guard reads a field's name, whatever their brackets, marks or lines, or an
// odd character (ARCHITECTURE §3.6; Questions 75, 83 to 86 and 93 to 100). A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import { holdsOdd, oddToAsk } from "@applycalm/browser-engine/guard/odd";
import {
  isNumberName,
  isSensitive,
  isShortName,
  namesADocument,
} from "@applycalm/browser-engine/guard/sensitive";
import type { QuestionAsk } from "@applycalm/core/questions";
import { heldOnly, holdsField, type Reader } from "./person-held.ts";
import { cleanLines, listless } from "./person-lines.ts";

/** Why a question is refused: its words name such a field, its draft's do, either holds an odd character, or it is too long to read. Any of these in an option refuses the options alone. */
export type Refusal = "question" | "draft" | "options" | "odd" | "long";

// How many words a name of such a field has at most, as the guard's longest, "name as it appears
// printed on the credit card", has nine; and how many a short name and the words read with it
// have, as "Expiry date" and "a / c".
const NAME_WORDS = 12;
const SHORT_WORDS = 3;

// A space or a line's end parts two words, and so does a bracket, as "Number (passport)" holds
// two. U+FEFF is no space here, so the guard reads a word it is inside of as one.
const SPACE = /[\p{Z}\t\n\v\f\r\x85]+/u;
const BRACKET = /[\p{Ps}\p{Pe}]/gu;
// Quotes and end marks around a word name nothing, but a full stop may, as "No." names a number.
const LEAD = /^["'`´‘’‚‛“”„‟«»‹›「」『』?؟!.,;:،؛…]+/u;
const TAIL = /["'`´‘’‚‛“”„‟«»‹›「」『』?؟!.,;:،؛…]+$/u;
// Every other sign parts words too, as "Passport.Number" holds two, with an apostrophe inside a
// word kept, as in "driver's", and dropped, as in "bank's", U+02BC with them; and every sign but a
// number's own, as ":" parts "details:No." and "•" parts "•#".
const NOT_WORD = /[^\p{L}\p{N}\p{M}\p{Cf}'’]+/gu;
const NOT_LETTER = /(?:[^\p{L}\p{N}\p{M}\p{Cf}]|ʼ)+/gu;
const NOT_NAMED = /[^\p{L}\p{N}\p{M}\p{Cf}'’ʼ.#/]+/gu;
const APOSTROPHES = /^['’ʼ]+|['’ʼ]+$/gu;
// A bracket with what it holds, which may stand inside a name, as in "Credit (required) card".
const INSIDE = /\p{Ps}[^\p{Ps}\p{Pe}]*\p{Pe}/gu;

/** `word` without the quotes and end marks around it, and with a full stop where its end marks start with one. */
function dotted(word: string): string {
  const end = TAIL.exec(word)?.[0] ?? "";
  const bare = word.slice(0, word.length - end.length).replace(LEAD, "");
  return end.startsWith(".") && bare !== "" ? `${bare}.` : bare;
}

/** The words of `text` between its spaces, each as `each` gives it. */
const split = (text: string, each: (word: string) => string): string[] =>
  text
    .split(SPACE)
    .map(each)
    .filter((word) => word !== "");

/** `word` without the full stops at its end, unless only they make it a short name, as "No." is. */
function shortDot(word: string, short: (name: string) => boolean): string {
  const bare = word.replace(/\.+$/u, "");
  return bare !== word && short(word) && !short(bare) ? word : bare;
}

/**
 * `text` without each bracket and what it holds, the innermost first, then what each bracket
 * held without the brackets inside it, as "Info (Credit (required) card)" holds "Credit card".
 */
function bracketsOf(text: string): string[] {
  const insides: string[] = [];
  const inside = (found: string): string => {
    insides.push(found.replaceAll(/^\p{Ps}|\p{Pe}$/gu, ""));
    return " ";
  };
  let bare = text;
  for (
    let next = bare.replaceAll(INSIDE, inside);
    next !== bare;
    next = bare.replaceAll(INSIDE, inside)
  )
    bare = next;
  return [bare, ...insides];
}

/**
 * The words of `text`, as written and with each letter in one form, each with its lines' list
 * marks and without, and each with its brackets' words, without them and in each bracket alone:
 * parted at spaces and brackets, with a full stop kept and without; at every sign, with
 * apostrophes and without; and at every sign but a number's own, each way once.
 */
function wordsOf(text: string, short: (name: string) => boolean): string[][] {
  const plain = text.normalize("NFKC");
  const forms = new Set(
    [text, plain, listless(text), listless(plain)].flatMap((form) => [form, ...bracketsOf(form)]),
  );
  const ways = [...forms].flatMap((form) => {
    const unbracketed = form.replaceAll(BRACKET, " ");
    return [
      split(unbracketed, dotted),
      split(unbracketed, (word) => word.replace(TAIL, "").replace(LEAD, "")),
      split(form.replaceAll(NOT_WORD, " "), (word) => word.replaceAll(APOSTROPHES, "")),
      split(form.replaceAll(NOT_LETTER, " "), (word) => word),
      split(form.replaceAll(NOT_NAMED, " "), (word) =>
        shortDot(word.replaceAll(APOSTROPHES, ""), short),
      ),
    ];
  });
  return [...new Map(ways.map((words) => [words.join(" "), words])).values()];
}

// One word with a sign inside it is read as a short name's group too, as the guard reads "A/C" in
// "A/C/details", and "A / C/details" with the spaces around its slash left out. A group of more
// words is read as its runs already read it, and costs the reader far more than a name does.
const GLUED = /^\S*[\p{L}\p{N}][^\p{L}\p{N}\p{M}\s]+[\p{L}\p{N}]\S*$/u;
const SPACED_SLASH = /\s*\/\s*/gu;

/** Each run of at most `most` of `words`, once. */
function runsOf(words: readonly string[], most: number): string[] {
  const runs = new Set<string>();
  for (const [at] of words.entries())
    for (let size = 1; size <= most && at + size <= words.length; size += 1)
      runs.add(words.slice(at, at + size).join(" "));
  return [...runs];
}

/**
 * Whether the words of `ways` name such a field: a run of a way's words read as a field's name, a
 * short name read with any other run of any way, before it or after it, or under one word a sign
 * glues, as "Expiry date" with "card" in "Card details (required). Expiry date", "No." with "Card"
 * in "Card/details No." and "Number" under "A/C/details", or a number's name with a document's,
 * as "رقم" with "Passport", however far apart (Question 85).
 */
function namesField(ways: readonly (readonly string[])[], reads: Reads): boolean {
  if (ways.some((words) => runsOf(words, NAME_WORDS).some((run) => reads.sensitive(run))))
    return true;
  const runs = [...new Set(ways.flatMap((words) => runsOf(words, SHORT_WORDS)))];
  const shorts = runs.filter((run) => reads.short(run));
  if (shorts.some((run) => reads.number(run)) && runs.some((run) => reads.document(run)))
    return true;
  const glued = new Map(runs.map((run) => [run, run.replaceAll(SPACED_SLASH, "/")]));
  return shorts.some((name) =>
    runs.some((other) => {
      const group = glued.get(other) ?? other;
      return (
        reads.sensitive(`${other} ${name}`) ||
        reads.sensitive(`${name} ${other}`) ||
        (GLUED.test(group) && reads.holds(name, [group]))
      );
    }),
  );
}

// How long a question and its draft are read for, in the work of the thread that reads them
// (person-read.ts).
const READ_MS = 10_000;
// How many of the guard's reads they take at most, about 2.2 times the longest made-up long form
// of the tests and 1.3 times its longest question of parts, so a crafted text is refused at once
// on any computer, before the clock (Questions 86, 100 and 101).
const READ_MOST = 100_000;
// A read of Arabic words counts as three, as it costs the guard three or four times an English one
// (Question 101).
const ARABIC = /\p{Script=Arabic}/u;
const ARABIC_READ = 3;

/** The milliseconds this thread worked since `since`. */
function workedSince(since: NodeJS.CpuUsage): number {
  const { user, system } = process.threadCpuUsage(since);
  return (user + system) / 1000;
}

/** The guard's readings of names, each read once, and whether the reading ran past its time or count. */
interface Reads {
  readonly sensitive: (name: string) => boolean;
  readonly holds: Reader;
  readonly short: (name: string) => boolean;
  readonly number: (name: string) => boolean;
  readonly document: (name: string) => boolean;
  readonly over: () => boolean;
}

/**
 * A reading of names as the guard reads them, each once, which past `ms` or past 100,000 reads
 * reads every name as the person's. Every read counts: a name, a name under its group, and
 * whether a run is a short name, a number's or a document's, for a card of Yes or No too.
 * A read of words that hold an Arabic letter counts as three.
 */
function readerOf(ms: number): Reads {
  const since = process.threadCpuUsage();
  let count = 0;
  let past = false;
  const over = (): boolean => past || workedSince(since) > ms;
  const once = (known: Map<string, boolean>, key: string, guard: () => boolean): boolean => {
    const before = known.get(key);
    if (before !== undefined) return before;
    past ||= count >= READ_MOST;
    count += ARABIC.test(key) ? ARABIC_READ : 1;
    const result = over() || guard();
    known.set(key, result);
    return result;
  };
  const names = new Map<string, boolean>();
  const held = new Map<string, boolean>();
  const shorts = new Map<string, boolean>();
  const numbers = new Map<string, boolean>();
  const documents = new Map<string, boolean>();
  return {
    sensitive: (name) => once(names, name, () => isSensitive({ name })),
    holds: (name, groups) =>
      once(held, JSON.stringify([name, groups]), () => isSensitive({ name, groups })),
    short: (name) => once(shorts, name, () => isShortName(name)),
    number: (name) => once(numbers, name, () => isNumberName(name)),
    document: (name) => once(documents, name, () => namesADocument(name)),
    over,
  };
}

// Twice the tool's limits on a question and a draft, as one character can stand for many once
// each letter takes its one form, as "ﷺ" stands for 18.
const QUESTION_MOST = 2_000;
const DRAFT_MOST = 8_000;
const grown = (text: string, most: number): boolean => text.normalize("NFKC").length > most;

// A held question may wrap inside a mark, as "Do you have a passport (\nrequired) in the UK?",
// and ends at a full stop after one, as "Do you have a passport (required). Number" goes on.
const oneLine = (question: string, test: (line: string) => boolean): boolean =>
  [false, true].some((joined) => {
    const lines = cleanLines(question, joined, true);
    return lines.length === 1 && test(lines[0]?.text ?? "");
  });

/** Why ac_ask_user refuses a question, if it does, and whether its card takes only Yes or No. */
export interface AskVerdict {
  readonly refusal: Refusal | undefined;
  readonly yesNo: boolean;
}

const refused = (refusal: Refusal): AskVerdict => ({ refusal, yesNo: false });

// A draft is read with its question, as "Number: " answers "Passport details". A question whether
// the person holds a thing whose words name no such field, as "Do you have a passport?", takes
// only Yes or No, so no words of an answer give the field's number (Questions 79 and 83).
export function askVerdict(ask: QuestionAsk, ms = READ_MS): AskVerdict {
  const { question, draft = "", options = [] } = ask;
  const offered = options.join("\n");
  // Words that read one way to a person and another to the guard are refused, whatever they say,
  // as "NABI" after an override shows "IBAN" (Question 93), and before they are read, so no odd
  // character takes the reader's time (Question 99).
  if (holdsOdd(question) || holdsOdd(draft)) return refused("odd");
  if (
    options.some((option) => holdsOdd(option) || option.trim() === "") ||
    grown(offered, DRAFT_MOST)
  )
    return refused("options");
  if (grown(question, QUESTION_MOST) || grown(draft, DRAFT_MOST)) return refused("long");
  const reads = readerOf(ms);
  const names = (text: string): boolean => namesField(wordsOf(text, reads.short), reads);
  if (names(question)) return refused(reads.over() ? "long" : "question");
  if (draft !== "" && names(`${question}\n${draft}`))
    return refused(reads.over() ? "long" : "draft");
  if (offered !== "" && names(`${question}\n${offered}`)) return refused("options");
  // The card shows the three together, so a draft and an option can name a field between them.
  if (draft !== "" && offered !== "" && names(`${question}\n${draft}\n${offered}`))
    return refused("options");
  // Read after the names, which tell the agent more.
  if (oddToAsk(`${question}\n${draft}`)) return refused("odd");
  if (offered !== "" && oddToAsk(`${question}\n${offered}`)) return refused("options");
  const yesNo =
    oneLine(question, (line) => heldOnly(line, reads.holds)) &&
    oneLine(question, (line) => holdsField(line, reads.holds));
  // A reader past its time reads every name as the person's, yesNo with them.
  if (reads.over()) return refused("long");
  return { refusal: undefined, yesNo };
}

/** Why ac_ask_user refuses a question, or nothing when the person may be asked it. */
export const personOnly = (ask: QuestionAsk, ms = READ_MS): Refusal | undefined =>
  askVerdict(ask, ms).refusal;

// Whether each saved question is asked, read once, as the saved answers change little.
const savedAsked = new Map<string, boolean>();
// How long one read of the saved answers reads questions it has not read, in the thread's work.
const SAVED_MS = 5_000;

/**
 * `saved` without an answer whose question names a field only the person fills, as one saved
 * before ac_ask_user refused such a question, or under an older reading, may; and without each
 * whose question is still unread, shortest first, after 5 s of the thread's work, which a later
 * read reads first. The first question read has the 10 s ac_ask_user gives one, so each is read
 * in full once.
 */
export function forAgent<Saved extends { readonly question: string }>(
  saved: readonly Saved[],
  budgetMs = SAVED_MS,
): Saved[] {
  const since = process.threadCpuUsage();
  const unread = [...new Set(saved.map(({ question }) => question))].filter(
    (question) => !savedAsked.has(question),
  );
  // One too long to read is refused unread, so the first question read has the 10 s.
  for (const question of unread.filter((each) => grown(each, QUESTION_MOST)))
    savedAsked.set(question, false);
  const read = unread
    .filter((question) => !savedAsked.has(question))
    .toSorted((one, other) => one.length - other.length);
  for (const [at, question] of read.entries()) {
    const left = at === 0 ? READ_MS : budgetMs - workedSince(since);
    if (left <= 0) break;
    const refusal = personOnly({ question }, left);
    // Only the clock cuts a read short; a question its whole 10 s leave unread is refused for good.
    if (refusal === "long" && at > 0 && workedSince(since) >= budgetMs) break;
    savedAsked.set(question, refusal === undefined);
  }
  return saved.filter(({ question }) => savedAsked.get(question) === true);
}
