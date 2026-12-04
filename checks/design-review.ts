import { lineOf, type Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

// Rule 30: every state an end-to-end test waits for is reviewed as a designer would. `shown`,
// `shownAt` and `shownWhen` wait and then review, so shown.ts alone calls Playwright's own waits.
// A wait for an event, such as `waitForEvent` or `waitForLoadState`, waits for no screen.
const e2eCode = /^apps\/desktop\/tests\/e2e\/.*\.tsx?$/;
const SHOWN = "apps/desktop/tests/e2e/shown.ts";
const WAIT = String.raw`waitFor(?:Function|URL|Selector|Navigation|ElementState)?(?![\w$])`;
const waitName = new RegExp(String.raw`^${WAIT}$`);
// A member or a name of a wait is refused whatever follows it, as a call with a type of any shape
// or a wait taken from its object. In brackets the name may also stand in a type, so there it is
// refused only when called, or when a member of it is.
const dottedWait = new RegExp(String.raw`\.\s*${WAIT}`, "g");
const bareWait = new RegExp(String.raw`(?<![\w$"'\x60])(?<!\.\s*)${WAIT}`, "g");
const bracketWait = new RegExp(String.raw`\[\s*(["'\x60])${WAIT}\1\s*\]\s*(?:[(<).]|\?\.)`, "g");
/** What may stand before a regular expression, where a slash cannot be a division. */
const beforePattern = /^$|[(,=:[!&|?{};+\-*%<>~^]$/;
/** The words after which a slash opens a pattern, as in `return /x/`. */
const KEYWORDS = new Set([
  "return",
  "typeof",
  "instanceof",
  "in",
  "new",
  "delete",
  "void",
  "throw",
  "case",
  "do",
  "else",
  "yield",
  "await",
]);

interface Scan {
  readonly text: string;
  readonly out: string[];
  /** For each template expression still open, the braces opened inside it and not yet closed. */
  readonly braces: number[];
  /** Whether a slash that may open a pattern or divide is read as a pattern. */
  readonly eager: boolean;
}

function blankOut(out: string[], from: number, to: number): void {
  for (let at = from; at < to; at += 1) if (out[at] !== "\n") out[at] = " ";
}

/** The closing quote of the string that opens at `at`, or the end of its line if it never closes. */
function stringEnd(text: string, at: number): number {
  let end = at + 1;
  while (end < text.length && text[end] !== text[at] && text[end] !== "\n")
    end += text[end] === "\\" ? 2 : 1;
  return Math.min(end, text.length);
}

/** Where a template's text from `at` stops: at its closing backtick or at a `${`. */
function templateEnd(text: string, at: number): number {
  let end = at;
  while (end < text.length && text[end] !== "`" && !text.startsWith("${", end))
    end += text[end] === "\\" ? 2 : 1;
  return Math.min(end, text.length);
}

/** Just past the regular expression that opens at `at`, its classes read as one. */
function patternEnd(text: string, at: number): number {
  let end = at + 1;
  let inClass = false;
  while (end < text.length && text[end] !== "\n" && (inClass || text[end] !== "/")) {
    if (text[end] === "\\") end += 1;
    else if (text[end] === "[" || text[end] === "]") inClass = text[end] === "[";
    end += 1;
  }
  return text[end] === "/" ? end + 1 : Math.min(end, text.length);
}

/** Blanks a template's text from `at`, and gives where the code after it, or in it, starts. */
function template(scan: Scan, at: number): number {
  const end = templateEnd(scan.text, at);
  blankOut(scan.out, at, end);
  if (end >= scan.text.length || scan.text[end] === "`") return end + 1;
  scan.braces.push(0);
  return end + 2;
}

/** Blanks the words of a string from `at`, unless they are only a wait's name. */
function quoted(scan: Scan, at: number): number {
  const { text } = scan;
  const end = text[at] === "`" ? templateEnd(text, at + 1) : stringEnd(text, at);
  // A template with an expression in it is code as well as words.
  const whole = text[end] === text[at];
  if (whole && waitName.test(text.slice(at + 1, end))) return end + 1;
  if (text[at] === "`") return template(scan, at + 1);
  blankOut(scan.out, at + 1, end);
  return whole ? end + 1 : end;
}

/** Where a brace that closes a template's expression goes back into its text, else -1. */
function closing(scan: Scan, at: number): number {
  const open = scan.braces.length - 1;
  const depth = scan.braces[open];
  if (depth === undefined || (scan.text[at] !== "{" && scan.text[at] !== "}")) return -1;
  if (scan.text[at] === "{") scan.braces[open] = depth + 1;
  else if (depth > 0) scan.braces[open] = depth - 1;
  else {
    scan.braces.pop();
    return template(scan, at + 1);
  }
  return -1;
}

/** Whether a slash at `at` opens a pattern: after an operator, a bracket or a keyword. */
function opensPattern({ out, eager }: Scan, at: number): boolean {
  let end = at - 1;
  while (end >= 0 && /\s/.test(out[end] ?? "")) end -= 1;
  const last = out[end] ?? "";
  // After `)`, `}`, `++` or `--`, as `if (x) /a/` beside `(x) / 2`, a slash may do either.
  if (/[)}]/.test(last) || (/[+-]/.test(last) && out[end - 1] === last)) return eager;
  if (beforePattern.test(last)) return true;
  let start = end;
  while (start >= 0 && /\w/.test(out[start] ?? "")) start -= 1;
  const word = out.slice(start + 1, end + 1).join("");
  // A property with a keyword's name, as `x.return`, is a value a slash divides.
  if (out[start] === ".") return false;
  // `of` is also a name a value may have.
  return word === "of" ? eager : KEYWORDS.has(word);
}

/** Blanks one comment, string or pattern at `at`, or steps over one character of code. */
function step(scan: Scan, at: number): number {
  const { text, out } = scan;
  if (text.startsWith("//", at) || text.startsWith("/*", at)) {
    const close = text.startsWith("//", at) ? text.indexOf("\n", at) : text.indexOf("*/", at + 2);
    const end = close < 0 ? text.length : close + (text[at + 1] === "*" ? 2 : 0);
    blankOut(out, at, end);
    return end;
  }
  if (text[at] === '"' || text[at] === "'" || text[at] === "`") return quoted(scan, at);
  if (text[at] === "/" && opensPattern(scan, at)) {
    const end = patternEnd(text, at);
    blankOut(out, at + 1, end - 1);
    return end;
  }
  const back = closing(scan, at);
  return back < 0 ? at + 1 : back;
}

/**
 * `text` with its comments, patterns and the words of its strings blanked, each offset kept. A
 * string that is only a wait's name stays, so a wait called in brackets still shows.
 */
function codeOf(text: string, eager: boolean): string {
  const scan: Scan = { text, out: text.split(""), braces: [], eager };
  for (let at = 0; at < text.length;) at = step(scan, at);
  return scan.out.join("");
}

/**
 * The offset of each wait in `text` that skips the review. A slash that may open a pattern or
 * divide is read both ways, and a wait either way shows is refused.
 */
function waitsIn(text: string): number[] {
  const offsets = [false, true].flatMap((eager) => {
    const code = codeOf(text, eager);
    const waits = [dottedWait, bareWait, bracketWait].flatMap((wait) => [...code.matchAll(wait)]);
    return waits.map((match) => match.index);
  });
  return [...new Set(offsets)].toSorted((one, other) => one - other);
}

/** Rule 30: no end-to-end test waits for a state without the design review of `shown`. */
export function findDesignReviewFaults(files: readonly TextFile[]): Finding[] {
  return files
    .filter((file) => e2eCode.test(file.path) && file.path !== SHOWN)
    .flatMap((file) => {
      const lines = file.text.split("\n");
      return waitsIn(file.text).map((offset) => {
        const line = lineOf(file.text, offset);
        return {
          check: "design-review",
          file: file.path,
          message: `Line ${line} waits without the design review: ${lines[line - 1]?.trim() ?? ""}`,
          fix: "Wait with shown(locator), shownAt(page, address) or shownWhen(page, test) from app.ts, which then review the screen as a designer would.",
        };
      });
    });
}

export const isE2eCode = (path: string): boolean => e2eCode.test(path);
