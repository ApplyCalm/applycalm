// How ac_ask_user parts a question into lines, each with a form's marks and a list's marks left
// out, for person-only.ts to read whether it asks only whether the person holds a thing. A change
// here is the owner's to read line by line (AGENTS.md, rule 28).

// The marks a form puts by a label to say it must be filled, which say nothing of the field. A
// full stop right after one ends no sentence, so "Card details (if any)." heads as "Card details".
const STATUS =
  /(?:\*|[([{]\s*(?:required|optional|mandatory|if\s+applicable|if\s+any|select\s+one|choose\s+one|yes\s*\/\s*no|yes\s+or\s+no|مطلوب|اختياري|إلزامي|الزامي)\s*[)\]}])(?:[^\S\n\r\u0085\u2028\u2029]*\.(?!\.))?/giu;
const LINE_END = /[\n\r\u0085\u2028\u2029]/u;
const LINE_ENDS = new RegExp(LINE_END.source, "gu");
// What the rest of a line holds when it goes on from a mark above: end marks alone, or a colon, a
// dash or a slash that parts it, as "(\nrequired) / Number" does.
const GOES_ON = /^\s*(?:[\s?؟.!:;,،؛]*$|:|[-‐-―/]\s)/u;

// A list's mark before a line, a bullet, a number, a letter or i to x, as "• Number", "1. Number"
// and "أ- الرقم" name a list's "Number". "CVV." and "DL)" are no such mark, as they name the field.
const COUNTS = String.raw`(?:[-–—‐‑‒―•◦▪▫●○■□►▸▹▶◄◂◃◀‣⁃∙·➤➢→⇒←⇐⬅➡✓✔✗✘☐☑☒+~>]\p{Variation_Selector}?)+\s*|(?:\p{Nd}+(?:\.\p{Nd}+)+[.):\-–—‐‑‒―⁃]?|\p{Nd}+[.):\-–—‐‑‒―⁃])\s+`;
const STEP = String.raw`(?:step|item|question|part|section|q|#)\s*\p{Nd}+(?:\.\p{Nd}+)*`;
const STEP_END = String.raw`[.):\-–—‐‑‒―⁃]`;
const LETTER = String.raw`(?:i{1,3}|iv|vi{0,3}|ix|x|\p{L})[.)]|\p{L}[-–—‐‑‒―⁃]`;
const LISTED = new RegExp(`^(?:${COUNTS}|(?:${STEP}${STEP_END}?|${LETTER})\\s+)`, "iu");
/** `line` without the list's `marks` before it, however many, as "1— 2— 3— 4— Card" gives "Card". */
function unlisted(line: string, marks = LISTED): string {
  let rest = line;
  for (let next = rest.replace(marks, ""); next !== rest; next = rest.replace(marks, ""))
    rest = next;
  return rest;
}

/** `text` with each line's list marks left out, as "Social\n1. Security number" reads as one name. */
export const listless = (text: string): string =>
  text
    .split(/\r\n?|[\n\u0085\u2028\u2029]/u)
    .map((line) => unlisted(line.trimStart()))
    .join("\n");

/** A line with a list's marks left out, with them as written, and with its form's marks kept. */
export type MarkedLine = {
  readonly text: string;
  readonly marked: string;
  readonly stated: string;
};

/** `line` with each run of spaces as one. */
const spaced = (line: string): string => line.replaceAll(/\s+/gu, " ").trim();

/** Whether the line of `text` from `at`, with a form's marks left out, goes on from the line above. */
function goesOn(text: string, at: number): boolean {
  const rest = text.slice(at);
  const end = rest.search(LINE_END);
  return GOES_ON.test(rest.slice(0, end < 0 ? undefined : end).replaceAll(STATUS, " "));
}

/** Whether `text` before `at` ends in a full stop, with spaces after it or none. */
function dotBefore(text: string, at: number): boolean {
  let back = at;
  while (back > 0 && /\s/u.test(text.charAt(back - 1))) back -= 1;
  return text.charAt(back - 1) === ".";
}

/**
 * `line` with each form's mark as a space, or each star alone where `bracketed` marks stay, as the
 * guard reads a star as a space; a status between two full stops keeps the last, as "Your card
 * details. (required)." reads as "Your card details. ." does, and with `stops` each keeps its own.
 */
const unmarked = (line: string, bracketed = false, stops = false): string =>
  line.replaceAll(STATUS, (found: string, at: number, whole: string) => {
    if (bracketed && !found.startsWith("*")) return found;
    return found.endsWith(".") && (stops || dotBefore(whole, at)) ? " ." : " ";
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
