// Whether a question of ac_ask_user, or its draft, asks for a field only the person fills, read
// as the guard reads a field's words (ARCHITECTURE §3.6). A change here is the owner's to read line
// by line (AGENTS.md, rule 28).
import type { QuestionAsk } from "@applycalm/core/questions";
import { heldOnly, holdsField, opensHeld, type Reader } from "./person-held.ts";
import {
  cleanLines,
  formsOf,
  type MarkedLine,
  markOf,
  partUnlisted,
  statedOf,
  statusesOnly,
  textsOf,
  unlisted,
} from "./person-lines.ts";
import { bareOf, cutsOf, insidesOf, openAt } from "./person-marks.ts";
import { type Reading, READ_MS, readerOf, workedSince } from "./person-reading.ts";

/** Why a question is refused: it asks for such a field, its draft does, or it is too long to read. */
export type Refusal = "question" | "draft" | "long";

const ENDING = /[\s?؟.!:;,،؛]+$/u;
// An end mark of a heading, a parting dash or slash, or a quote or a space beside one, as each
// of '"Card details?" .' and "Card details. -".
const HEADING_MARK = /[\s?؟.!:;,،؛…\-‐-―⁃/"'`´‘’‚‛“”„‟«»‹›「」『』]/u;
const BESIDE = /[\s"'`´‘’‚‛“”„‟«»‹›「」『』]/gu;
/** `text` before the end marks, quotes and spaces at its end, and those end marks alone. */
function endOf(text: string): readonly [string, string] {
  // Read from the end one sign at a time, so a long run of marks takes one pass.
  let at = text.length;
  while (at > 0 && HEADING_MARK.test(text.charAt(at - 1))) at -= 1;
  return [text.slice(0, at), text.slice(at).replaceAll(BESIDE, "")];
}
// How many words a heading has at most, as a long line asks or tells and names no group, and how
// many a heading ended by a full stop has, as "Card details." does.
const HEADING_WORDS = 6;
const NAME_WORDS = 2;
// How many lines back a line is read under, as a form's heading stands a few lines above.
const BACK = 8;

// A bracket or a quote at either end of a name, as in "(Number)" or "«الرقم»".
const WRAPPED = /^[\s([{)\]}"'`´‘’‚‛“”„‟«»‹›「」『』]+|[\s([{)\]}"'`´‘’‚‛“”„‟«»‹›「」『』]+$/gu;
// A quote at the start of a group, and at either end of one, as in '"Card details"'.
const QUOTE_FIRST = /^\s*["'`´‘’‚‛“”„‟«»‹›「」『』]/u;
const QUOTED = /^[\s"'`´‘’‚‛“”„‟«»‹›「」『』]+|[\s"'`´‘’‚‛“”„‟«»‹›「」『』]+$/gu;
/** `name` with no end mark, and with no end mark but a dot, as "No" and "No." of "No.?". */
function endsOf(name: string): [string, string] {
  const end = ENDING.exec(name)?.[0] ?? "";
  const short = name.slice(0, name.length - end.length);
  return [short, end.startsWith(".") ? `${short}.` : short];
}

/**
 * The names `text` gives: as written, unbracketed and unwrapped, each with no end mark but a dot,
 * and unwrapped again, as written and so, as '"Number."?' names "Number" and '"No.?"?' "No.".
 */
function namesOf(text: string): string[] {
  return [
    ...new Set(
      [text, bareOf(text), text.replaceAll(WRAPPED, "")].flatMap((name) => {
        const [short, dotted] = endsOf(name);
        const unwrapped = short.replaceAll(WRAPPED, "");
        return [name, short, dotted, unwrapped, ...endsOf(unwrapped)];
      }),
    ),
  ].filter((name) => name !== "");
}

/** The lines before `at`, as far back as a heading stands. */
const before = <Line>(lines: readonly Line[], at: number): Line[] =>
  lines.slice(Math.max(0, at - BACK), at);

/** The parts of `line` between its parting marks, as "Card" and "Visa" in "Card: Visa". */
const segmentsOf = (line: string, cuts = cutsOf(line)): string[] =>
  [0, ...cuts.map(([, to]) => to)].map((from, at) =>
    line.slice(from, cuts[at]?.[0] ?? line.length),
  );

/**
 * Each part of `line` under the parts before it, as "Passport details: Number / Issuing country"
 * holds "Number" under "Passport details"; then the last part under all before it, all after the
 * first mark under the first part, and all inside a bracket that nothing closes under the rest.
 */
function partsOf(line: string): (readonly [string, readonly string[]])[] {
  const open = openAt(line);
  const inside = open === undefined ? [] : [[line.slice(open + 1), [line.slice(0, open)]] as const];
  const cuts = cutsOf(line);
  const [first, last] = [cuts[0], cuts.at(-1)];
  if (first === undefined || last === undefined) return [[line, []], ...inside];
  const parts = segmentsOf(line, cuts);
  const heads = markedHeadings(line, cuts);
  const around = (at: number): string[] => [
    ...before(parts, at),
    ...before(heads, at).flat(),
    ...parts.slice(at + 1, at + 1 + BACK),
  ];
  return [
    ...parts.map((part, at) => [part, around(at)] as const),
    [line.slice(last[1]), headsBefore(line, last)],
    [line.slice(first[1]), headsBefore(line, first)],
    ...inside,
  ];
}

/**
 * The heading each part of `line` gives with the parting mark after it, where the part alone
 * gives none, as "Your card details." of "Your card details.: Visa" heads with its colon.
 */
function markedHeadings(line: string, cuts = cutsOf(line)): string[][] {
  return cuts.map(([from, to], at) => {
    const start = cuts[at - 1]?.[1] ?? 0;
    const alone = headingOf(line.slice(start, from));
    return alone.length > 0 ? [] : headingOf(line.slice(start, to).trim());
  });
}
const headsOf = (line: string): string[] => markedHeadings(line).flat();

/** `line` before `cut`, and its heading with the cut's mark where it heads only so. */
function headsBefore(line: string, [from, to]: readonly [number, number]): string[] {
  const bare = line.slice(0, from);
  return headingOf(bare).length > 0 ? [bare] : [bare, ...headingOf(line.slice(0, to).trim())];
}

// The guard reads a bracket's words only beside a short name, as "Number" under "تفاصيل هذه البطاقة
// (if any)" (sensitive.ts, `shortNameAsks`), the longest of five words, as "if yes, travel document
// number", read without its brackets and with a hyphen, a slash, a colon or a star as a space.
const SHORT_WORDS = 6;
const isShort = (name: string): boolean =>
  bareOf(name)
    .split(/[\s\-‐‑‒–—_/:*]+/u)
    .filter((word) => /[\p{L}\p{N}]/u.test(word.replaceAll("\u0640", ""))).length <= SHORT_WORDS;
/** `group` as written, without its brackets or quotes, and as a heading, the forms a group is read in. */
const groupFormsOf = (group: string): string[] => [
  group,
  bareOf(group),
  group.replaceAll(QUOTED, ""),
  ...headingOf(group),
];
/** The reader of `reading` with the lines `stated` among a short name's groups. */
const withStated = ({ read, short }: Reading, stated: readonly string[]): Reader =>
  stated.length === 0
    ? read
    : (name, groups) => read(name, short(name) ? [...groups, ...stated] : groups);

/** `group` as a heading without its end marks and quotes, when it has as few words as one. */
function headingOf(group: string): string[] {
  const [rest, marks] = endOf(group);
  const unquoted = rest.replaceAll(QUOTED, "");
  // A list's mark inside a quote is left out, as in '"1. Card details."', where linesOf kept it, and
  // in a part after a mark a bullet, a number, or a marked letter before two words, as in
  // "Info - 1. Card details." and "Info - A. Card details.", where "S. Bank" keeps its "S.".
  const heading = QUOTE_FIRST.test(rest) ? unlisted(unquoted) : partUnlisted(unquoted);
  const words = heading.split(/\s+/u).length;
  // A full stop alone ends a sentence, so it ends a heading only of a name's few words; any other
  // end, as "Card details?", "Your card details…" or "Your card details? (required).", heads.
  return words > HEADING_WORDS || (words > NAME_WORDS && marks === ".") ? [] : [heading];
}

/** Whether the guard reads `line` as a field only the person fills: under `groups`, or by its parts. */
function readsSensitive(line: string, groups: readonly string[], read: Reader): boolean {
  const partAsks = ([part, above]: readonly [string, readonly string[]]): boolean =>
    namesOf(part).some((name) => read(name, [...groups, ...above]));
  if (namesOf(line).some((name) => read(name, groups)) || partsOf(line).some(partAsks)) return true;
  const insides = insidesOf(line);
  const under = insides.length === 0 ? groups : [...groups, bareOf(line)];
  return insides.some((inside) => readsSensitive(inside, under, read));
}

// Every mark that parts a line, and every bracket whether or not it closes, as the words between
// any two may name a field or its group: "Document (type: Passport)" names one above "Number: ".
const PIECE = /[([{)\]}]|:|\s[-‐-―/]\s/u;
/** The words of `line` between each two of its parting marks and brackets. */
const piecesOf = (line: string): string[] =>
  line
    .split(PIECE)
    .map((piece) => piece.trim())
    .filter((piece) => piece !== "");

/** `pieces` but for each that is a form's mark alone, as "required" of "Number (required) Format". */
const lessStatuses = (pieces: readonly string[]): string[] =>
  pieces.filter((piece) => !statusesOnly(`(${piece})`));
/** The pieces of `line` with its statuses, as "Number" of "Number (required) Format: AB1234567". */
const statedPieces = ({ text, stated }: MarkedLine): string[] =>
  stated === text ? [] : lessStatuses(piecesOf(stated));

/** Whether the guard reads any of `names` as such a field, under the other `pieces` of its line or `groups`. */
const piecesAsk = (
  names: readonly string[],
  pieces: readonly string[],
  groups: readonly string[],
  read: Reader,
): boolean =>
  names.some((piece) =>
    namesOf(piece).some((name) =>
      read(name, [...pieces.filter((other) => other !== piece), ...groups]),
    ),
  );

// A list's mark may name a field with its line's words, as "D. O. B." does, so the question is read
// with its marks too, as a list's name and a field's, and each line that had one as a field's name.
function marksAsk(lines: readonly MarkedLine[], { read, check }: Reading): boolean {
  const marked = lines.filter(({ text, marked: line }) => line !== text);
  if (marked.length === 0) return false;
  const whole = textsOf(lines, true).join("\n");
  return (
    check({ role: "combobox", tag: "select", name: whole }) ||
    read(whole, []) ||
    marked.some(({ marked: line }) => read(line, []))
  );
}

// The guard reads the question as the name of a list, and each line under the lines before it,
// unless the question is held, as a field's name; and each piece of a line under the rest. A held
// question's mark is read as a name alone, as "D. O. B." before "Do you have one?".
function questionAsks(lines: readonly MarkedLine[], held: boolean, reading: Reading): boolean {
  const { read, check } = reading;
  const texts = textsOf(lines);
  const text = texts.join("\n");
  if (check({ role: "combobox", tag: "select", name: text })) return true;
  // A line's own statuses head its words too, as "تفاصيل هذه البطاقة (if any): الرقم" asks.
  const linesAsk = (line: string, at: number): boolean => {
    const above = [
      ...before(texts, at),
      ...before(texts, at).flatMap(headsOf),
      ...before(texts, at).flatMap(colonHeads),
    ];
    const stated = withStated(reading, statedOf(lines.slice(Math.max(0, at - BACK), at + 1)));
    const pieces = [
      ...new Set([...piecesOf(line), ...lines.slice(at, at + 1).flatMap(statedPieces)]),
    ];
    return (
      readsSensitive(line, above, stated) ||
      piecesAsk(pieces, pieces, [...above, ...above.flatMap(piecesOf)], stated)
    );
  };
  if (held) return lines.some((line) => markOf(line) !== "" && read(markOf(line), []));
  return read(text, []) || texts.some(linesAsk) || marksAsk(lines, reading);
}

/** The text before and after the last colon of `line`: where no bracket is open, or where one is. */
const labelAt = (line: string, brackets: boolean): (readonly [string, string])[] => {
  const colon = cutsOf(line, brackets).findLast(([from, to]) => line.slice(from, to).includes(":"));
  return colon === undefined || colon[0] === 0
    ? []
    : [[line.slice(0, colon[0]), line.slice(colon[1])]];
};
/**
 * The headings a label of `line`, or of a bracket in it, gives with its colon where the label alone
 * gives none, as "Payroll a / c.:" of "Info (Payroll a / c.: Visa)" does.
 */
const colonHeads = (line: string): string[] =>
  [line, ...insidesOf(line)].flatMap((text) =>
    [...labelAt(text, true), ...labelAt(text, false)].flatMap(([label]) =>
      headingOf(label).length > 0 ? [] : headingOf(`${label.trimEnd()}:`),
    ),
  );
// A label that ends in a number, as "Section 1", heads by the words after its colon too.
const NUMBERED = /\p{Nd}$/u;
// How much a question and its draft are read for, in units of the guard's work.
const READ_LIMIT = 80_000_000;
// Twice the tool's limits on a question and a draft, as one character can stand for many once
// each letter takes its one form, as "ﷺ" stands for 18.
const QUESTION_MOST = 2_000;
const DRAFT_MOST = 8_000;
const grown = (text: string, most: number): boolean => text.normalize("NFKC").length > most;

/** A draft line's labels, its pieces, the pieces of its labels, and its headings for the lines below. */
type Drafted = {
  readonly labels: string[];
  readonly pieces: string[];
  readonly named: string[];
  readonly headings: string[];
};

/**
 * A draft line's labels, the text before its last colon where no bracket is open and where one
 * is, as "Name: Rana (Passport number: )" holds both, and its headings for the lines below: its
 * first label, or all of a line with no colon, and each part of it, as "Card" of "Card: Visa:",
 * and each piece of the line, as "Passport" of "Document type: Passport".
 */
function labelOf(line: string): Drafted {
  const found = [...labelAt(line, true), ...labelAt(line, false)];
  const [label, value] = found[0] ?? [line, ""];
  const heading = NUMBERED.test(label.trim()) ? [label, value] : [label];
  const pieces = piecesOf(line);
  const own = heading.flatMap((text) => [text, ...segmentsOf(text)]);
  return {
    labels: [...new Set(found.map(([text]) => text))],
    pieces,
    named: [...new Set(found.flatMap(([text]) => piecesOf(text)))],
    // A part heads with the mark after it where it heads only so, as "Your card details.:" does.
    headings: [...new Set([...own, ...colonHeads(line), ...pieces, ...headsOf(line)])],
  };
}

/** Whether `label` is `alone` with only a form's marks after it, as "Number (required)" is. */
function endsInStatus(label: string, alone: string): boolean {
  const bare = alone.trimEnd();
  return bare !== "" && label.startsWith(bare) && statusesOnly(label.slice(bare.length));
}

// A label with words after its status is read by its pieces, as "Number (required) Format" under
// "Passport" names the number; one that ends in its status reads as the label.
function saidAsks(
  own: Drafted,
  said: Drafted | undefined,
  groups: readonly string[],
  read: Reader,
) {
  const labels = (said?.labels ?? []).filter(
    (label) => !own.labels.some((alone) => endsInStatus(label, alone)),
  );
  return piecesAsk(
    lessStatuses(labels.flatMap(piecesOf)),
    lessStatuses(said?.pieces ?? []),
    groups,
    read,
  );
}

/**
 * A draft line's labels, where one that is a form's mark alone names its field after the colon, as
 * "*: IBAN" does; its headings are those after the mark where they hold a label or end a sentence,
 * as "*: Managed the client's account." heads no field below, but "*: Card details" heads "Number".
 */
function ownOf(text: string): Drafted {
  if (!text.startsWith(":")) return labelOf(text);
  const rest = text.slice(1).trim();
  const named = labelOf(`${rest}:`);
  return rest.includes(":") || /[.!?؟]$/u.test(rest)
    ? { ...named, headings: labelOf(rest).headings }
    : named;
}
// A label that is a form's mark alone inside a bracket, as "(*: IBAN)" and "((optional): Number)".
const FREED = /[([{]\s*:\s*([^:()[\]{}]+)/gu;

// Each label is read under the question, its last lines, the headings above it, as "Passport: UK"
// heads "Number: ", and itself; each piece under the rest. A line is read with its list's mark too,
// as "D. O. B.: " asks, and a line with no label heads with it, as "D. O. B." over "Day: ".
function draftAsks(
  lines: readonly MarkedLine[],
  questioned: readonly MarkedLine[],
  reading: Reading,
): boolean {
  const question = textsOf(questioned);
  const last = before(question, question.length);
  const asked = [
    ...new Set([
      question.join("\n"),
      ...last,
      ...last.flatMap(piecesOf),
      ...last.flatMap(headsOf),
      ...last.flatMap(colonHeads),
    ]),
  ];
  const drafted = lines.map((line) => ({
    own: ownOf(line.text),
    freed: [...line.text.matchAll(FREED)].map((found) => labelOf(`${(found[1] ?? "").trim()}:`)),
    kept: line.marked === line.text ? undefined : labelOf(line.marked),
    // The line with its statuses, whose labels' pieces are read too, as "Number (required) Format: "
    // under "Passport details" asks.
    said: line.stated === line.text ? undefined : labelOf(line.stated),
    stated: statedOf([line]),
  }));
  const askedStated = statedOf(before(questioned, questioned.length));
  return drafted.some(({ own, freed, kept, said, stated }, at) => {
    const heads = before(drafted, at).flatMap((line) => [
      ...line.own.headings,
      ...(line.own.labels.length === 0 ? (line.kept?.headings.slice(0, 1) ?? []) : []),
    ]);
    const read = withStated(reading, [
      ...askedStated,
      ...before(drafted, at).flatMap((line) => line.stated),
      ...stated,
    ]);
    const groups = [...new Set([...asked, ...heads])];
    const labelsAsk = ({ labels, pieces, named }: Drafted): boolean =>
      labels.some((label) => readsSensitive(label, groups, read)) ||
      piecesAsk(named, pieces, groups, read);
    if ([own, ...freed].some(labelsAsk) || saidAsks(own, said, groups, read)) return true;
    if (kept === undefined) return false;
    if (own.labels.length === 0) return labelsAsk(kept);
    return kept.labels.some((label) => reading.read(label, []));
  });
}

// A held question may wrap inside a mark, as "Do you have a bank account (\nrequired) in the UK?",
// and ends at a full stop after one, as "Do you have a bank account (required). Number" goes on.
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

// The whole draft of a question that opens as a held one is read too, held or not, as "Please also
// type your IBAN here." asks under "Do you have a BIC handy?". A held question, which asks whether
// the person holds a field only they fill, takes only Yes or No, so no words of an answer give the
// field (Question 79). "Do you have a portfolio?" holds no such field, and takes words.
export function askVerdict({ question, draft }: QuestionAsk, ms = READ_MS): AskVerdict {
  if (grown(question, QUESTION_MOST) || grown(draft ?? "", DRAFT_MOST)) return refused("long");
  const reading = readerOf(READ_LIMIT, ms, groupFormsOf, isShort);
  const { read, check, over } = reading;
  const questions = formsOf(question);
  const held = oneLine(question, (line) => heldOnly(line, read));
  if (questions.some((lines) => questionAsks(lines, held, reading)))
    return refused(over() ? "long" : "question");
  // Every line of a question is read, but a draft's line only by its label, so a draft is read with
  // its split statuses joined too, where "Number" would stand on a line with no colon.
  const drafts = formsOf(draft ?? "", true);
  const opens = oneLine(question, opensHeld);
  const asks = drafts.some(
    (lines) =>
      questions.some((asked) => draftAsks(lines, asked, reading)) ||
      (opens &&
        lines.length > 0 &&
        [false, true].some((marked) => check({ name: textsOf(lines, marked).join("\n") }))),
  );
  if (asks) return refused(over() ? "long" : "draft");
  const yesNo = held && oneLine(question, (line) => holdsField(line, read));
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
 * `saved` without an answer whose question asks for a field only the person fills, as one saved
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
    // Only the clock cuts a read short; a question past the units is refused for good.
    if (refusal === "long" && at > 0 && workedSince(since) >= SAVED_MS) break;
    savedAsked.set(question, refusal === undefined);
  }
  return saved.filter(({ question }) => savedAsked.get(question) === true);
}
