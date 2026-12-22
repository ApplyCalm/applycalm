// Lightweight TypeScript tokenizer for repository checks: skips comments and keeps each string and
// pattern as one token so checks never confuse prose or parens inside them with syntax.
export interface Token {
  readonly kind: "string" | "word" | "punct" | "pattern";
  readonly text: string;
}

type OnComment = (start: number, end: number) => void;

function readQuoted(
  source: string,
  start: number,
  onComment?: OnComment,
): { readonly end: number; readonly value: string } {
  const quote = source[start] ?? "";
  let out = "";
  let i = start + 1;
  while (i < source.length) {
    const ch = source[i] ?? "";
    if (ch === "\\" && i + 1 < source.length) {
      out += source[i + 1] ?? "";
      i += 2;
      continue;
    }
    if (ch === quote) return { end: i + 1, value: out };
    if (quote === "`" && ch === "$" && source[i + 1] === "{") {
      const end = read(source, { start: i + 2, inHole: true, onComment }).end;
      out += source.slice(i, end);
      i = end;
      continue;
    }
    out += ch;
    i += 1;
  }
  return { end: source.length, value: out };
}

/** A slash after one of these starts a pattern. After a name, a number or a bracket it divides. */
const BEFORE_PATTERN = /^(?:[=(,:;!&|?{[+\-*%~^>]|return|typeof|case|of|in|await|yield|else|do)$/;
const PATTERN = /\/(?![*/])(?:[^\\/[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/y;

/** The pattern that starts at `i`, or undefined when the slash there is no pattern's. */
function patternAt(source: string, i: number, tokens: readonly Token[]): string | undefined {
  const before = tokens.at(-1);
  if (source[i] !== "/" || before?.kind === "string") return undefined;
  if (before !== undefined && !BEFORE_PATTERN.test(before.text)) return undefined;
  // After `n++` or `n--` it divides.
  if (/^[+-]$/.test(before?.text ?? "") && /\+\+|--/.test(source.slice(0, i).trimEnd().slice(-2)))
    return undefined;
  PATTERN.lastIndex = i;
  return PATTERN.exec(source)?.[0];
}

function skipComment(source: string, i: number): number | undefined {
  if (source[i] === "/" && source[i + 1] === "/") {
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

interface Reading {
  readonly start?: number;
  /** Stop after the brace that closes a template's `${`, whose code starts at `start`. */
  readonly inHole?: boolean;
  readonly onComment?: OnComment | undefined;
}

/** Reads `source` into tokens, and tells `onComment` where each comment starts and ends. */
function read(source: string, { start = 0, inHole = false, onComment }: Reading = {}) {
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
      onComment?.(i, afterComment);
      i = afterComment;
      continue;
    }
    const pattern = patternAt(source, i, tokens);
    if (pattern !== undefined) {
      tokens.push({ kind: "pattern", text: pattern });
      i += pattern.length;
      continue;
    }
    if (QUOTE.test(ch)) {
      const { end, value } = readQuoted(source, i, onComment);
      tokens.push({ kind: "string", text: value });
      i = end;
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

/** Blanks out each comment and keeps every offset and line. Comment marks in a string stay. */
export function blankComments(source: string): string {
  let out = "";
  let from = 0;
  read(source, {
    onComment: (start, end) => {
      out += source.slice(from, start) + source.slice(start, end).replaceAll(/[^\n]/g, " ");
      from = end;
    },
  });
  return out + source.slice(from);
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
