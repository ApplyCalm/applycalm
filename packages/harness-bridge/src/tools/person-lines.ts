// How ac_ask_user parts a question or its draft into lines, each with a form's marks and a list's
// marks left out, for person-only.ts to read as the guard reads a field's words. A change here is
// the owner's to read line by line (AGENTS.md, rule 28).

// The marks a form puts by a label to say it must be filled, which say nothing of the field. A
// full stop right after one ends no sentence, so "Card details (if any)." heads as "Card details".
const STATUS =
  /(?:\*|[([{]\s*(?:required|optional|mandatory|if\s+applicable|if\s+any|select\s+one|choose\s+one|yes\s*\/\s*no|yes\s+or\s+no|مطلوب|اختياري|إلزامي|الزامي)\s*[)\]}])(?:[^\S\n\r\u0085\u2028\u2029]*\.(?!\.))?/giu;
const LINE_END = /[\n\r\u0085\u2028\u2029]/u;
const LINE_ENDS = new RegExp(LINE_END.source, "gu");
// What the rest of a line holds when it goes on from a mark above: end marks, closing brackets and
// quotes alone, or a colon, a dash or a slash that parts it, as "(\nrequired) / Number" does.
const GOES_ON = /^\s*(?:[\s?؟.!:;,،؛)\]}"'”’»]*$|[)\]}"'”’»]*\s*:|[-‐-―/](?:\s|$))/u;

// A list's mark before a line, a bullet, a number, a letter or i to x, as "• Number", "1. Number"
// and "أ- الرقم" name a list's "Number". "CVV." and "DL)" are no such mark, as they name the field.
const BULLETS = String.raw`(?:[-–—‐‑‒―•◦▪▫●○■□►▸▹▶◄◂◃◀‣⁃∙·➤➢→⇒←⇐⬅➡✓✔✗✘☐☑☒+~>]\p{Variation_Selector}?)+\s*`;
const COUNTS = String.raw`${BULLETS}|(?:\p{Nd}+(?:\.\p{Nd}+)+[.):\-–—‐‑‒―⁃]?|\p{Nd}+[.):\-–—‐‑‒―⁃])\s+`;
const STEP = String.raw`(?:step|item|question|part|section|q|#)\s*\p{Nd}+(?:\.\p{Nd}+)*`;
const STEP_END = String.raw`[.):\-–—‐‑‒―⁃]`;
const LETTER = String.raw`(?:i{1,3}|iv|vi{0,3}|ix|x|\p{L})[.)]|\p{L}[-–—‐‑‒―⁃]`;
const LISTED = new RegExp(`^(?:${COUNTS}|(?:${STEP}${STEP_END}?|${LETTER})\\s+)`, "iu");
// After a mark a list's mark has a mark of its own: a bullet, a number, a step or a roman numeral
// with one, or a letter before a bracket or a dash. A word's number with none, as "Q1" of "Focus: Q1
// Swift code migration" and "2.0" of "Release: 2.0", starts a name.
const PARTED = new RegExp(
  `^(?:${BULLETS}|(?:\\p{Nd}+(?:\\.\\p{Nd}+)*${STEP_END}|${STEP}${STEP_END}|(?:i{2,3}|iv|vi{1,3}|ix)[.)]|\\p{L}[)\\-–—‐‑‒―⁃])\\s+)`,
  "iu",
);
// A letter with a full stop may be a name's initial, as "S." of "Office: S. Bank" is.
const INITIAL = /^\p{L}\.\s+/u;
/** `line` without the list's `marks` before it, however many, as "1— 2— 3— 4— Card" gives "Card". */
export function unlisted(line: string, marks = LISTED): string {
  let rest = line;
  for (let next = rest.replace(marks, ""); next !== rest; next = rest.replace(marks, ""))
    rest = next;
  return rest;
}

/**
 * `part` after a mark without its list's marks, and without one letter with a full stop where two
 * words or more are left, as "A. Card details" leaves "Card details" and "S. Bank" stays.
 */
export function partUnlisted(part: string): string {
  const listed = unlisted(part, PARTED);
  const lettered = listed.replace(INITIAL, "");
  return lettered !== listed && lettered.split(/\s+/u).length > 1
    ? unlisted(lettered, PARTED)
    : listed;
}

/** Whether `text` holds only a form's marks, as " (required)" does. */
export const statusesOnly = (text: string): boolean => text.replaceAll(STATUS, "").trim() === "";

/** A line with a list's marks left out, with them as written, and with its form's marks kept. */
export type MarkedLine = {
  readonly text: string;
  readonly marked: string;
  readonly stated: string;
};

/** `line` with each run of spaces as one. */
const spaced = (line: string): string => line.replaceAll(/\s+/gu, " ").trim();

/**
 * Whether the line of `text` from `at`, with a form's marks left out, goes on from the line above,
 * where a dash before a list's mark starts a list's line, as "(\nrequired) - 1. Number" does.
 */
function goesOn(text: string, at: number): boolean {
  const rest = text.slice(at).replaceAll(STATUS, " ");
  const end = rest.search(LINE_END);
  const line = rest.slice(0, end < 0 ? undefined : end);
  const item = /^\s*[-‐-―]\s+(.*)$/u.exec(line)?.[1];
  return GOES_ON.test(line) && (item === undefined || unlisted(item) === item);
}

/**
 * Whether `text` before `at` ends in a full stop, with spaces, a form's marks or closing quotes after
 * it, as "Your card details. * (required)." and '"Your card details." (required).' do.
 */
function dotBefore(text: string, at: number): boolean {
  const before = text
    .slice(0, at)
    .replaceAll(STATUS, (found: string) => (found.endsWith(".") ? "." : " "));
  return /\.[\s"'”’»]*$/u.test(before);
}

/** Whether a full stop follows `at` in `text`, after spaces or none, as in "Your card details *. .". */
const dotAfter = (text: string, at: number): boolean => /^\s*\./u.test(text.slice(at));

/**
 * `line` with each form's mark as a space, or each star alone where `bracketed` marks stay, as the
 * guard reads a star as a space; a status between two full stops keeps the last, as "Your card
 * details. (required)." reads as "Your card details. ." does, and with `stops` each keeps its own
 * where words follow, as "Do you have a bank account (required). Number" goes on.
 */
const unmarked = (line: string, bracketed = false, stops = false): string =>
  line.replaceAll(STATUS, (found: string, at: number, whole: string) => {
    if (bracketed && !found.startsWith("*")) return found;
    const after = at + found.length;
    const kept =
      (stops && whole.slice(after).trim() !== "") || dotBefore(whole, at) || dotAfter(whole, after);
    return found.endsWith(".") && kept ? " ." : " ";
  });

/**
 * The lines of `text`, with a form's marks left out and each run of spaces as one, and with a mark
 * that spans a line's end on one line, or `joined` with the line after it, and its full stop where
 * `stops`.
 */
const linesOf = (text: string, joined = false, stops = false): MarkedLine[] =>
  text
    // A mark that spans a line's end keeps the end after it, so the line below stays a line of its
    // own, unless it goes on there, as "Do you have a bank account (\nrequired)?" is one line.
    .replaceAll(STATUS, (found: string, at: number, whole: string) => {
      if (!LINE_END.test(found)) return found;
      const one = found.replaceAll(LINE_ENDS, " ");
      return joined || goesOn(whole, at + found.length) ? one : `${one}\n`;
    })
    .split(/\r\n?|[\n\u0085\u2028\u2029]/u)
    .map((line) => {
      const marked = spaced(unmarked(line, false, stops));
      return { text: unlisted(marked), marked, stated: unlisted(spaced(unmarked(line, true))) };
    })
    .filter((line) => line.text !== "");

/** The lines of `text` with one form of each letter and no invisible mark. */
export const cleanLines = (text: string, joined = false, stops = false): MarkedLine[] =>
  linesOf(text.normalize("NFKC").replaceAll(/\p{Cf}/gu, ""), joined, stops);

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
 * The lines of `text` as clean and as written, as the guard reads an invisible mark inside a word
 * its own way, which the clean lines lose; and, where `joins`, as clean with each status split over
 * a line's end on one line, as "Number (\nrequired) (9 digits): " labels its number.
 */
export function formsOf(text: string, joins = false): MarkedLine[][] {
  const forms = [cleanLines(text), linesOf(signsFolded(text))];
  if (joins) forms.push(cleanLines(text, true));
  const keys = forms.map((lines) => JSON.stringify(lines));
  return forms.filter((_, at) => keys.indexOf(keys[at] ?? "") === at);
}

/** The texts of `lines`, with their list's marks left out, or with them. */
export const textsOf = (lines: readonly MarkedLine[], marked = false): string[] =>
  lines.map((line) => (marked ? line.marked : line.text));
// The guard reads a round bracket of Latin words with the word before it, which a status's words
// leave as it reads alone, as "تفاصيل هذه البطاقة (if any)" heads as "البطاقة"; so that word heads.
export const statedOf = (lines: readonly MarkedLine[]): string[] =>
  lines.flatMap(({ text, stated }) =>
    stated === text
      ? []
      : [...stated.matchAll(STATUS)].flatMap((found) => {
          const word = /([^\s()]+)[\s()]*$/u.exec(stated.slice(0, found.index))?.[1] ?? "";
          const read = found[0].startsWith("(") && !/\p{sc=Arabic}/u.test(found[0]);
          return read && /\p{L}/u.test(word) ? [word] : [];
        }),
  );

/** The list's marks before `line`, as "1." or "D. O." of "D. O. B.". */
export const markOf = ({ text, marked }: MarkedLine): string =>
  marked.slice(0, marked.length - text.length).trim();
