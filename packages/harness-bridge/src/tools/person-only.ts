// Whether a question of ac_ask_user, or its draft, holds words that name a field only the person
// fills, read as the guard reads a field's name, whatever their brackets, marks or lines
// (ARCHITECTURE §3.6; Questions 75 and 83 to 85). A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import { isSensitive, isShortName } from "@applycalm/browser-engine/guard/sensitive";
import type { QuestionAsk } from "@applycalm/core/questions";
import { heldOnly, holdsField, type Reader } from "./person-held.ts";
import { cleanLines } from "./person-lines.ts";

/** Why a question is refused: its words name such a field, its draft's do, or it is too long to read. */
export type Refusal = "question" | "draft" | "long";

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
// word kept, as in "driver's", and dropped, as in "bank's".
const NOT_WORD = /[^\p{L}\p{N}\p{M}\p{Cf}'’]+/gu;
const NOT_LETTER = /[^\p{L}\p{N}\p{M}\p{Cf}]+/gu;
const APOSTROPHES = /^['’]+|['’]+$/gu;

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

/**
 * The words of `text`, parted at spaces and brackets, with a full stop kept and without, and
 * parted at every sign, with apostrophes and without, each way once.
 */
function wordsOf(text: string): string[][] {
  const unbracketed = text.replaceAll(BRACKET, " ");
  const ways = [
    split(unbracketed, dotted),
    split(unbracketed, (word) => word.replace(TAIL, "").replace(LEAD, "")),
    split(text.replaceAll(NOT_WORD, " "), (word) => word.replaceAll(APOSTROPHES, "")),
    split(text.replaceAll(NOT_LETTER, " "), (word) => word),
  ];
  return [...new Map(ways.map((words) => [words.join(" "), words])).values()];
}

/** Each run of at most `most` of `words`, once. */
function runsOf(words: readonly string[], most: number): string[] {
  const runs = new Set<string>();
  for (const [at] of words.entries())
    for (let size = 1; size <= most && at + size <= words.length; size += 1)
      runs.add(words.slice(at, at + size).join(" "));
  return [...runs];
}

/**
 * Whether `words` name such a field: a run of them read as a field's name, or a short name read
 * with any other run of them, before it or after it, as "Expiry date" with "card" in "Card
 * details (required). Expiry date", however far apart (Question 85).
 */
function namesField(words: readonly string[], sensitive: (name: string) => boolean): boolean {
  if (runsOf(words, NAME_WORDS).some((run) => sensitive(run))) return true;
  const others = runsOf(words, SHORT_WORDS);
  return others
    .filter((run) => isShortName(run))
    .some((name) =>
      others.some((other) => sensitive(`${other} ${name}`) || sensitive(`${name} ${other}`)),
    );
}

// How long a question and its draft are read for, in the work of the thread that reads them
// (person-read.ts).
const READ_MS = 10_000;
// How many names they are read as at most, about four times the longest real form, so a crafted
// text is refused at once on any computer, before the clock (Question 86).
const READ_MOST = 100_000;

/** The milliseconds this thread worked since `since`. */
function workedSince(since: NodeJS.CpuUsage): number {
  const { user, system } = process.threadCpuUsage(since);
  return (user + system) / 1000;
}

/**
 * A reading of names as the guard reads them, each once, which past `ms` or its 100,000th name
 * reads every name as the person's.
 */
function readerOf(ms: number) {
  const since = process.threadCpuUsage();
  const read = new Map<string, boolean>();
  const over = (): boolean => read.size >= READ_MOST || workedSince(since) > ms;
  const sensitive = (name: string): boolean => {
    const known = read.get(name) ?? (over() || isSensitive({ name }));
    read.set(name, known);
    return known;
  };
  return { sensitive, over };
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
export function askVerdict({ question, draft = "" }: QuestionAsk, ms = READ_MS): AskVerdict {
  if (grown(question, QUESTION_MOST) || grown(draft, DRAFT_MOST)) return refused("long");
  const { sensitive, over } = readerOf(ms);
  const names = (text: string): boolean =>
    wordsOf(text).some((words) => namesField(words, sensitive));
  if (names(question)) return refused(over() ? "long" : "question");
  if (draft !== "" && names(`${question}\n${draft}`)) return refused(over() ? "long" : "draft");
  const read: Reader = (name, groups) => over() || isSensitive({ name, groups });
  const yesNo =
    oneLine(question, (line) => heldOnly(line, read)) &&
    oneLine(question, (line) => holdsField(line, read));
  // A reader past its time reads every name as the person's, yesNo with them.
  if (over()) return refused("long");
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
    const left = at === 0 ? READ_MS : SAVED_MS - workedSince(since);
    if (left <= 0) break;
    const refusal = personOnly({ question }, left);
    // Only the clock cuts a read short; a question its whole 10 s leave unread is refused for good.
    if (refusal === "long" && at > 0 && workedSince(since) >= SAVED_MS) break;
    savedAsked.set(question, refusal === undefined);
  }
  return saved.filter(({ question }) => savedAsked.get(question) === true);
}
