// Lightweight TypeScript tokenizer for repository checks: skips comments and keeps string
// literals as single tokens so checks never confuse prose or parens inside strings with syntax.
export interface Token {
  readonly kind: "string" | "word" | "punct";
  readonly text: string;
}

function readQuoted(
  source: string,
  start: number,
  quote: string,
): { readonly end: number; readonly value: string } {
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
    out += ch;
    i += 1;
  }
  return { end: source.length, value: out };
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

const WORD_START = /[A-Za-z_$]/;
const WORD_CHAR = /[A-Za-z0-9_$]/;

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i] ?? "";
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    const afterComment = skipComment(source, i);
    if (afterComment !== undefined) {
      i = afterComment;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      const { end, value } = readQuoted(source, i, ch);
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
  }
  return tokens;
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
