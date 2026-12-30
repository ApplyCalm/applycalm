// Lightweight TypeScript tokenizer for repository checks: skips comments and keeps each string and
// pattern as one token so checks never confuse prose or parens inside them with syntax.
export interface Token {
  readonly kind: "string" | "word" | "punct" | "pattern";
  readonly text: string;
}

type OnSpan = (start: number, end: number) => void;

/** Told, in order, where each comment, each piece of a string's text and each pattern stands. */
interface Listeners {
  readonly onComment?: OnSpan;
  readonly onText?: OnSpan;
  readonly onPattern?: OnSpan;
}

/**
 * The string of a tag's attribute, whose quote stands right after its `=`. It runs to the next such
 * quote, over lines too, and a backslash in it is a letter like any other.
 */
function readAttribute(source: string, start: number, listeners: Listeners) {
  const end = source.indexOf(source[start] ?? "", start + 1);
  if (end === -1) return undefined;
  listeners.onText?.(start + 1, end);
  return { end: end + 1, value: source.slice(start + 1, end) };
}

/**
 * Reads the string that starts at `start`, or answers undefined for a quote with no partner on its
 * line, such as the apostrophe of a tag's text, which opens none.
 */
function readQuoted(
  source: string,
  start: number,
  listeners: Listeners,
): { readonly end: number; readonly value: string } | undefined {
  const quote = source[start] ?? "";
  if (quote !== "`" && source[start - 1] === "=") return readAttribute(source, start, listeners);
  let out = "";
  let i = start + 1;
  let text = i;
  while (i < source.length) {
    const ch = source[i] ?? "";
    if (ch === "\\" && i + 1 < source.length) {
      out += source[i + 1] ?? "";
      i += 2;
      continue;
    }
    if (ch === "\n" && quote !== "`") return undefined;
    if (ch === quote) {
      listeners.onText?.(text, i);
      return { end: i + 1, value: out };
    }
    if (quote === "`" && ch === "$" && source[i + 1] === "{") {
      listeners.onText?.(text, i);
      const end = read(source, { start: i + 2, inHole: true, ...listeners }).end;
      out += source.slice(i, end);
      i = end;
      text = end;
      continue;
    }
    out += ch;
    i += 1;
  }
  if (quote !== "`") return undefined;
  listeners.onText?.(text, source.length);
  return { end: source.length, value: out };
}

/**
 * A slash after one of these starts a pattern, as after `=>`. After a name, a number or a closing
 * bracket it divides, and beside `<` or `>` it is a tag's.
 */
const BEFORE_PATTERN = /^(?:[=(,:;!&|?{[+\-*%~^]|return|typeof|case|of|in|await|yield|else|do)$/;
const PATTERN = /\/(?![*/])(?:[^\\/[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/y;

/** The pattern that starts at `i`, or undefined when the slash there is no pattern's. */
function patternAt(source: string, i: number, tokens: readonly Token[]): string | undefined {
  const before = tokens.at(-1);
  if (source[i] !== "/" || before?.kind === "string") return undefined;
  const { kind, text: earlier } = tokens.at(-2) ?? {};
  const isArrow = before?.text === ">" && earlier === "=" && kind === "punct";
  if (before !== undefined && !isArrow && !BEFORE_PATTERN.test(before.text)) return undefined;
  // In `a.in / b` the word is a name.
  if (before?.kind === "word" && earlier === ".") return undefined;
  // After `n++` or `n--` it divides.
  if (/^[+-]$/.test(before?.text ?? "") && /\+\+|--/.test(source.slice(0, i).trimEnd().slice(-2)))
    return undefined;
  PATTERN.lastIndex = i;
  return PATTERN.exec(source)?.[0];
}

function skipComment(source: string, i: number): number | undefined {
  // In a tag's text, `https://a.example` starts no comment.
  const isAddress = source[i - 1] === ":" && /\S/.test(source[i + 2] ?? "");
  if (source[i] === "/" && source[i + 1] === "/" && !isAddress) {
    const nl = source.indexOf("\n", i + 2);
    return nl === -1 ? source.length : nl + 1;
  }
  if (source[i] === "/" && source[i + 1] === "*") {
    const end = source.indexOf("*/", i + 2);
    return end === -1 ? source.length : end + 2;
  }
  return undefined;
}

const QUOTE = /["'`]/;
const WORD_START = /[A-Za-z_$]/;
const WORD_CHAR = /[A-Za-z0-9_$]/;

interface Reading extends Listeners {
  readonly start?: number;
  /** Stop after the brace that closes a template's `${`, whose code starts at `start`. */
  readonly inHole?: boolean;
}

/** Reads `source` into tokens, and tells the listeners what it passes. */
function read(source: string, { start = 0, inHole = false, ...listeners }: Reading = {}) {
  const tokens: Token[] = [];
  let depth = inHole ? 1 : Infinity;
  let i = start;
  while (i < source.length) {
    const ch = source[i] ?? "";
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    const afterComment = skipComment(source, i);
    if (afterComment !== undefined) {
      listeners.onComment?.(i, afterComment);
      i = afterComment;
      continue;
    }
    const pattern = patternAt(source, i, tokens);
    if (pattern !== undefined) {
      tokens.push({ kind: "pattern", text: pattern });
      listeners.onPattern?.(i, i + pattern.length);
      i += pattern.length;
      continue;
    }
    const string = QUOTE.test(ch) ? readQuoted(source, i, listeners) : undefined;
    if (string !== undefined) {
      tokens.push({ kind: "string", text: string.value });
      i = string.end;
      continue;
    }
    if (WORD_START.test(ch)) {
      let end = i + 1;
      while (end < source.length && WORD_CHAR.test(source[end] ?? "")) end += 1;
      tokens.push({ kind: "word", text: source.slice(i, end) });
      i = end;
      continue;
    }
    tokens.push({ kind: "punct", text: ch });
    i += 1;
    if (ch === "{") depth += 1;
    else if (ch === "}") depth -= 1;
    if (depth === 0) break;
  }
  return { tokens, end: i };
}

export const tokenize = (source: string): Token[] => read(source).tokens;

/** Blanks out what `read` tells the listener that `listen` makes, and keeps every offset and line. */
function blanked(source: string, listen: (onSpan: OnSpan) => Listeners): string {
  let out = "";
  let from = 0;
  const blank: OnSpan = (start, end) => {
    out += source.slice(from, start) + source.slice(start, end).replaceAll(/[^\n]/g, " ");
    from = end;
  };
  read(source, listen(blank));
  return out + source.slice(from);
}

/** Blanks out each comment and keeps every offset and line. Comment marks in a string stay. */
export const blankComments = (source: string): string =>
  blanked(source, (onComment) => ({ onComment }));

/**
 * Blanks out the text of each string and pattern, and keeps the code of a template's `${…}`. A text
 * that `keeps` answers for, by where it starts, stays.
 */
export const blankStrings = (source: string, keeps?: (start: number) => boolean): string =>
  blanked(source, (onSpan) => ({
    onText: (start, end) => {
      if (keeps?.(start) !== true) onSpan(start, end);
    },
    onPattern: onSpan,
  }));

/** Just after the string that starts at `start`, or `start` itself when none does. */
export const stringEnd = (source: string, start: number): number =>
  QUOTE.test(source[start] ?? "") ? (readQuoted(source, start, {})?.end ?? start) : start;

/** Just after the brace that closes the one at `start`. */
export const braceEnd = (source: string, start: number): number =>
  read(source, { start: start + 1, inHole: true }).end;

/** The text of each string, also of one inside a template's `${…}`, without the code around it. */
export function stringTexts(source: string): string[] {
  const texts: string[] = [];
  read(source, { onText: (start, end) => texts.push(source.slice(start, end)) });
  return texts;
}

/** Returns the index of the matching closing bracket/paren/brace, or tokens.length if unclosed. */
export function matchingToken(
  tokens: readonly Token[],
  openIndex: number,
  openText: string,
  closeText: string,
): number {
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token?.kind !== "punct") continue;
    if (token.text === openText) depth += 1;
    else if (token.text === closeText) depth -= 1;
    if (depth === 0) return i;
  }
  return tokens.length;
}

const mark = (token: Token): string => (token.kind === "punct" ? token.text : "");

/**
 * The parts that commas part between the bracket at `open` and its own end. An empty one, as the
 * first of `[, b]`, keeps its place.
 */
export function partsOf(tokens: readonly Token[], open: number): Token[][] {
  const parts: Token[][] = [[]];
  let depth = 0;
  for (const token of tokens.slice(open + 1)) {
    if (/[([{]/.test(mark(token))) depth += 1;
    else if (/[)\]}]/.test(mark(token))) depth -= 1;
    if (depth < 0) break;
    if (mark(token) === "," && depth === 0) parts.push([]);
    else parts.at(-1)?.push(token);
  }
  if (parts.at(-1)?.length === 0) parts.pop();
  return parts;
}
