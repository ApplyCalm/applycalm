// Whether a question of ac_ask_user, or its draft, asks for a field only the person fills, read
// as the guard reads a field's words (ARCHITECTURE §3.6). A change here is the owner's to read line
// by line (AGENTS.md, rule 28).
import { type FieldWords, isSensitive, ODD_MARKS } from "@applycalm/browser-engine/guard/sensitive";
import type { QuestionAsk } from "@applycalm/core/questions";

/** Why a question is refused: it asks for such a field, its draft does, or it is too long to read. */
export type Refusal = "question" | "draft" | "long";

// The marks a form puts by a label to say it must be filled, which say nothing of the field. A
// full stop right after one ends no sentence, so "Card details (if any)." heads as "Card details".
const STATUS =
  /(?:\*|[([{]\s*(?:required|optional|mandatory|if\s+applicable|if\s+any|select\s+one|choose\s+one|yes\s*\/\s*no|yes\s+or\s+no|مطلوب|اختياري|إلزامي|الزامي)\s*[)\]}])(?:[^\S\n\r\u0085\u2028\u2029]*\.(?!\.))?/giu;
const LINE_END = /[\n\r\u0085\u2028\u2029]/u;

// A list's mark before a line, a bullet, a number, a letter or i to x, as "• Number", "1. Number"
// and "أ- الرقم" name a list's "Number". "CVV." and "DL)" are no such mark, as they name the field.
const LISTED =
  /^(?:(?:[-–—‐‑‒―•◦▪▫●○■□►▸▹▶◄◂◃◀‣⁃∙·➤➢→⇒←⇐⬅➡✓✔✗✘☐☑☒+~>]\p{Variation_Selector}?)+\s*|(?:(?:step|item|question|part|section|q|#)\s*\p{Nd}+(?:\.\p{Nd}+)*[.):\-–—‐‑‒―⁃]?|\p{Nd}+(?:\.\p{Nd}+)+[.):\-–—‐‑‒―⁃]?|\p{Nd}+[.):\-–—‐‑‒―⁃]|(?:i{1,3}|iv|vi{0,3}|ix|x|\p{L})[.)]|\p{L}[-–—‐‑‒―⁃])\s+)/iu;
/** `line` without the list's marks before it, however many, as "1— 2— 3— 4— Card" gives "Card". */
function unlisted(line: string): string {
  let rest = line;
  for (let next = rest.replace(LISTED, ""); next !== rest; next = rest.replace(LISTED, ""))
    rest = next;
  return rest;
}

/** A line with a list's marks left out, with them as written, and with its form's marks kept. */
type MarkedLine = { readonly text: string; readonly marked: string; readonly stated: string };

/** `line` with each run of spaces as one. */
const spaced = (line: string): string => line.replaceAll(/\s+/gu, " ").trim();

/** The lines of `text`, with a form's marks left out and each run of spaces as one. */
const linesOf = (text: string): MarkedLine[] =>
  text
    // A mark that spans a line's end keeps the end, so the line below stays a line of its own.
    .replaceAll(STATUS, (found) => (LINE_END.test(found) ? "\n" : found))
    .split(/\r\n?|[\n\u0085\u2028\u2029]/u)
    .map((line) => {
      const marked = spaced(line.replaceAll(STATUS, " "));
      return { text: unlisted(marked), marked, stated: unlisted(spaced(line)) };
    })
    .filter((line) => line.text !== "");

/** The lines of `text` with one form of each letter and no invisible mark. */
const cleanLines = (text: string): MarkedLine[] =>
  linesOf(text.normalize("NFKC").replaceAll(/\p{Cf}/gu, ""));

/**
 * `text` with each sign that has one form of punctuation, a symbol, a digit or a space in that
 * form, as a fullwidth colon or bracket parts a line as its own does, and each letter and mark kept.
 */
const signsFolded = (text: string): string =>
  text.replaceAll(/[^\p{L}\p{M}\p{Cf}]/gu, (sign) => {
    const one = sign.normalize("NFKC");
    return /^[\p{P}\p{S}\p{N}\p{Z}]+$/u.test(one) ? one : sign;
  });

/**
 * The lines of `text` as written and as clean, as the guard reads an invisible mark inside a word
 * its own way, which the clean lines lose.
 */
function formsOf(text: string): MarkedLine[][] {
  const written = linesOf(signsFolded(text));
  const clean = cleanLines(text);
  return JSON.stringify(written) === JSON.stringify(clean) ? [clean] : [clean, written];
}

/** The texts of `lines`, with their list's marks left out, or with them. */
const textsOf = (lines: readonly MarkedLine[], marked = false): string[] =>
  lines.map((line) => (marked ? line.marked : line.text));
// A form hands the guard a heading with its marks, as "البطاقة (if any)" reads as a card's.
const statedOf = (lines: readonly MarkedLine[]): string[] =>
  lines.flatMap(({ text, stated }) => (stated === text ? [] : [stated]));

/** The list's marks before `line`, as "1." or "D. O." of "D. O. B.". */
const markOf = ({ text, marked }: MarkedLine): string =>
  marked.slice(0, marked.length - text.length).trim();

// Arabic's short vowels and its tatweel after an Arabic letter, which a writer may add to a word
// and which change no word.
const ARABIC_MARKS = /(?<=\p{sc=Arabic})[ؐ-ًؚ-ٰٟۖ-ۭـ]+/gu;

// A card's answer is free text, so only a question that asks whether the person holds a thing, in
// a few words that ask nothing more, is held: "Do you have a bank account in the UK?".
const WORD = String.raw`(?!(?:and|or|also|then|plus|please|kindly|reply|respond|share|send|give|provide|enter|type|write|tell|state|list|specify|include|attach|upload|confirm|its|it|their|them|which|what|whose|where|when|how|if|so|but|[وف]?(?:ما|ماذا|كم|هل|اين|أين|متى|كيف|اي|أي|اذكر|اكتب|ادخل|أدخل|يرجى|الرجاء|شارك|زود|اخبر|أخبر|ارسل|أرسل|ثم|او|أو|رقمه|رقمها|اسمه|اسمها)|و)(?![\p{L}\p{N}]))[\p{L}\p{N}][\p{L}\p{N}'’-]*`;
const HELD = new RegExp(
  String.raw`^(?:(?:(?:do|does|did|will|would) you (?:currently |already |still )?(?:have|hold|own|possess|carry)|have you (?:got|ever had|ever held|had|held))(?: ${WORD}){1,8}(?: or not)?|هل (?:لديك|عندك|تملك|تمتلك|تحمل)(?: ${WORD}){1,8}(?: (?:أم|ام|أو|او) لا)?) ?[?؟]?$`,
  "iu",
);
// "Passport details: Number" names a field under a group, as a form's label does: a colon, or a
// dash or slash with a space each side, parts them where no bracket is open.
const PARTING = /[([{)\]}]|\s*(?::|\s[-‐-―/]\s)\s*/gu;
const OPENS = /^[([{]$/u;
const CLOSES = /^[)\]}]$/u;
const OPENER = new Map([
  [")", "("],
  ["]", "["],
  ["}", "{"],
]);
const BRACKETED = /\([^()]*\)|\[[^[\]]*\]|\{[^{}]*\}/gu;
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

/** Whether each bracket of `line` closes one of its own kind, as "[ ... )" does not. */
function paired(line: string): boolean {
  const open: string[] = [];
  for (const [mark] of line.matchAll(/[([{)\]}]/gu))
    if (OPENS.test(mark)) open.push(mark);
    else if (open.pop() !== OPENER.get(mark)) return false;
  return open.length === 0;
}

/** Where `line` parts, as the start and end of each parting mark, else with no bracket counted. */
function cutsOf(line: string, brackets = true): (readonly [number, number])[] {
  const counted = brackets && paired(line);
  const cuts: (readonly [number, number])[] = [];
  let depth = 0;
  for (const found of line.matchAll(PARTING)) {
    const [mark] = found;
    if (OPENS.test(mark)) depth += 1;
    else if (CLOSES.test(mark)) depth -= 1;
    else if (!counted || depth === 0) cuts.push([found.index, found.index + mark.length]);
  }
  return cuts;
}

/** `text` with no bracket and what it holds, however deep. */
function bareOf(text: string): string {
  let bare = text;
  while (BRACKETED.test(bare)) bare = bare.replaceAll(BRACKETED, " ");
  return bare.replaceAll(/\s+/gu, " ").trim();
}

/** The text inside each bracket of `line`, innermost first, as "Passport details: Number" in "(Passport details: Number)". */
function insidesOf(line: string): string[] {
  const insides = new Set<string>();
  let rest = line;
  while (BRACKETED.test(rest))
    rest = rest.replaceAll(BRACKETED, (found) => {
      insides.add(found.slice(1, -1));
      return " ";
    });
  return [...insides];
}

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

/** Where the first bracket of `line` that nothing closes opens, as in "Name: Rana (Passport no". */
function openAt(line: string): number | undefined {
  const opens: { readonly mark: string; readonly index: number }[] = [];
  for (const { 0: mark, index } of line.matchAll(/[([{)\]}]/gu))
    if (OPENS.test(mark)) opens.push({ mark, index });
    else if (opens.at(-1)?.mark === OPENER.get(mark)) opens.pop();
  return opens[0]?.index;
}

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

/** Whether the guard reads a field with `name`, under any of `groups`, as the person's. */
type Reader = (name: string, groups: readonly string[]) => boolean;
/** A reader, a check of one field's words, and whether they read past their limit. */
type Reading = {
  readonly read: Reader;
  readonly check: (field: FieldWords) => boolean;
  readonly over: () => boolean;
};

// What one reading costs the guard: 300 for each text and each of its characters, and that again
// for each bracket it holds, as the guard reads each bracket's words too, in the form NFKC gives
// each sign, as the guard reads "⒜" as "(a)".
const CALL = 15_000;
const weightOf = (text: string): number => {
  const read = text.normalize("NFKC");
  return (300 + read.length) * (1 + (read.match(/[([{]/gu)?.length ?? 0));
};
// The guard reads all of a field's texts twice when one has such marks (sensitive.ts).
const timesOf = (texts: readonly string[]): number =>
  texts.some((text) => ODD_MARKS.test(text)) ? 2 : 1;
// The most units one reading of the guard takes, so the time is read again between readings.
const RUN_MOST = 2_000_000;

/** `groups` in runs of at most RUN_MOST units by `costOf`, or of one group that costs more. */
function runsOf(groups: readonly string[], costOf: (group: string) => number): string[][] {
  const runs: string[][] = [];
  let run: string[] = [];
  let units = 0;
  for (const group of groups) {
    if (run.length > 0 && units + costOf(group) > RUN_MOST) {
      runs.push(run);
      [run, units] = [[], 0];
    }
    run.push(group);
    units += costOf(group);
  }
  return run.length === 0 ? runs : [...runs, run];
}
// How long a question and its draft are read for, in the work of the app's own thread, as the
// units above miss some ways the guard's work grows.
const READ_MS = 2_000;

/** The milliseconds the app's own thread worked since `since`. */
function workedSince(since: NodeJS.CpuUsage): number {
  const { user, system } = process.threadCpuUsage(since);
  return (user + system) / 1000;
}

/** `group` as a heading without its end marks and quotes, when it has as few words as one. */
function headingOf(group: string): string[] {
  const [rest, marks] = endOf(group);
  const unquoted = rest.replaceAll(QUOTED, "");
  // A list's mark inside a quote is left out, as in '"1. Card details."', where linesOf kept it; in
  // a part after a mark it is a name's, as "S." of "Office: S. Bank".
  const heading = QUOTE_FIRST.test(rest) ? unlisted(unquoted) : unquoted;
  const words = heading.split(/\s+/u).length;
  // A full stop alone ends a sentence, so it ends a heading only of a name's few words; any other
  // end, as "Card details?", "Your card details…" or "Your card details? (required).", heads.
  return words > HEADING_WORDS || (words > NAME_WORDS && marks === ".") ? [] : [heading];
}

/**
 * A reader that reads a name under the groups it has not read it under, with and without their
 * brackets, in runs, as the guard reads each group of a field on its own (sensitive.ts,
 * `asksByWords`), each run with a group that has the guard read all twice when one has. Past
 * `limit` units, or 2 s of the thread's work, it reads every field as the person's, and `over`
 * says so.
 */
function readerOf(limit: number): Reading {
  const read = new Map<string, Set<string>>();
  const kept = new Map<string, readonly string[]>();
  const groupForms = (group: string): readonly string[] =>
    kept.get(group) ??
    kept
      .set(group, [group, bareOf(group), group.replaceAll(QUOTED, ""), ...headingOf(group)])
      .get(group) ?? [group];
  const weights = new Map<string, number>();
  const weighed = (text: string): number =>
    weights.get(text) ?? weights.set(text, weightOf(text)).get(text) ?? 0;
  const since = process.threadCpuUsage();
  let spent = 0;
  const over = (): boolean => spent > limit || workedSince(since) > READ_MS;
  const reader: Reader = (name, groups) => {
    const under = read.get(name) ?? new Set<string>();
    read.set(name, under);
    const fresh = [...new Set(["", ...groups.flatMap(groupForms)])];
    const unread = fresh.filter((group) => !under.has(group));
    // The time is read here too, as the work between two readings may be long, as a deep bracket's.
    if (unread.length === 0) return over();
    const own = weighed(name);
    const twice = unread.find((group) => ODD_MARKS.test(group));
    for (const run of runsOf(unread, (group) => weighed(group) + own)) {
      const texts = twice === undefined || run.includes(twice) ? run : [...run, twice];
      spent +=
        timesOf([name, ...texts]) * texts.reduce((sum, group) => sum + weighed(group) + own, CALL);
      if (over()) return true;
      if (isSensitive({ name, groups: texts.filter((group) => group !== "") })) return true;
    }
    for (const group of unread) under.add(group);
    return false;
  };
  const check = (field: FieldWords): boolean => {
    spent += timesOf([field.name]) * (CALL + weighed(field.name));
    return over() || isSensitive(field);
  };
  return { read: reader, check, over };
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
  const linesAsk = (line: string, at: number): boolean => {
    const above = [
      ...before(texts, at),
      ...statedOf(before(lines, at)),
      ...before(texts, at).flatMap(headsOf),
    ];
    const pieces = piecesOf(line);
    return (
      readsSensitive(line, above, read) ||
      piecesAsk(pieces, pieces, [...above, ...above.flatMap(piecesOf)], read)
    );
  };
  if (held) return lines.some((line) => markOf(line) !== "" && read(markOf(line), []));
  return (
    read(text, []) ||
    texts.some(linesAsk) ||
    lines.some(({ text: own, stated }, at) => stated !== own && linesAsk(stated, at)) ||
    marksAsk(lines, reading)
  );
}

/** The text before and after the last colon of `line`: where no bracket is open, or where one is. */
const labelAt = (line: string, brackets: boolean): (readonly [string, string])[] => {
  const colon = cutsOf(line, brackets).findLast(([from, to]) => line.slice(from, to).includes(":"));
  return colon === undefined || colon[0] === 0
    ? []
    : [[line.slice(0, colon[0]), line.slice(colon[1])]];
};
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
    headings: [...new Set([...own, ...pieces, ...headsOf(line)])],
  };
}

// Each label is read under the question, its last lines, the headings above it, as "Passport: UK"
// heads "Number: ", and itself; each piece under the rest. A line is read with its list's mark too,
// as "D. O. B.: " asks, and a line with no label heads with it, as "D. O. B." over "Day: ".
function draftAsks(
  lines: readonly MarkedLine[],
  questioned: readonly MarkedLine[],
  read: Reader,
): boolean {
  const question = textsOf(questioned);
  const last = before(question, question.length);
  const asked = [
    ...new Set([
      question.join("\n"),
      ...last,
      ...statedOf(before(questioned, questioned.length)),
      ...last.flatMap(piecesOf),
      ...last.flatMap(headsOf),
    ]),
  ];
  const drafted = lines.map((line) => ({
    own: labelOf(line.text),
    kept: line.marked === line.text ? undefined : labelOf(line.marked),
    said: line.stated === line.text ? undefined : labelOf(line.stated),
    stated: statedOf([line]),
  }));
  const labelsAsk = ({ labels, pieces, named }: Drafted, groups: readonly string[]): boolean =>
    labels.some((label) => readsSensitive(label, groups, read)) ||
    piecesAsk(named, pieces, groups, read);
  return drafted.some(({ own, kept, said }, at) => {
    const heads = before(drafted, at).flatMap((line) => [
      ...line.own.headings,
      ...line.stated,
      ...(line.own.labels.length === 0 ? (line.kept?.headings.slice(0, 1) ?? []) : []),
    ]);
    const groups = [...new Set([...asked, ...heads])];
    if (labelsAsk(own, groups) || (said !== undefined && labelsAsk(said, groups))) return true;
    if (kept === undefined) return false;
    if (own.labels.length === 0) return labelsAsk(kept, groups);
    return kept.labels.some((label) => read(label, []));
  });
}

// A held question's whole draft is read too, as "Yes. Please also type your IBAN here." asks.
export function personOnly({ question, draft }: QuestionAsk): Refusal | undefined {
  if (grown(question, QUESTION_MOST) || grown(draft ?? "", DRAFT_MOST)) return "long";
  const reading = readerOf(READ_LIMIT);
  const { read, check, over } = reading;
  const questions = formsOf(question);
  const [clean = []] = questions;
  const held = clean.length === 1 && HELD.test((clean[0]?.text ?? "").replaceAll(ARABIC_MARKS, ""));
  if (questions.some((lines) => questionAsks(lines, held, reading)))
    return over() ? "long" : "question";
  const drafts = formsOf(draft ?? "");
  const asks = drafts.some(
    (lines) =>
      questions.some((asked) => draftAsks(lines, asked, read)) ||
      (held &&
        lines.length > 0 &&
        [false, true].some((marked) => check({ name: textsOf(lines, marked).join("\n") }))),
  );
  if (!asks) return undefined;
  return over() ? "long" : "draft";
}
