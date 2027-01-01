// The parts of a line of a read, as Playwright writes them, for elements.ts and what hides a value.
import { Option, Schema } from "effect";

// Playwright writes each element as `- key` or `- key: text`. A key that holds ": ", " #", a brace
// or a backtick is put in single quotes, each quote inside written twice.
const LEAD = /^ *- /;
const QUOTED = /^'((?:[^']|'')*)'(?=:(?: |$)|$)/;
// The key: a role, its name written as JSON, and the attributes in brackets, the ref among them.
const KEY = /^([a-z]+)(?: ("(?:[^"\\]|\\.)*"))?((?: \[[^\]]*\])*)$/;

/** A line of a read: its spaces and dash, its key, whether the key is quoted, and what follows. */
export interface LineParts {
  readonly lead: string;
  readonly key: string;
  readonly quoted: boolean;
  /** "", or ":" before the lines under it, or ": " and the element's text. */
  readonly tail: string;
}

/** The parts of `line`, or nothing when it is no line of an element. */
export function partsOf(line: string): LineParts | undefined {
  const lead = LEAD.exec(line)?.[0];
  if (lead === undefined) return undefined;
  const body = line.slice(lead.length);
  if (body.startsWith("'")) {
    const quoted = QUOTED.exec(body);
    if (quoted === null) return undefined;
    const key = (quoted[1] ?? "").replaceAll("''", "'");
    return { lead, key, quoted: true, tail: body.slice(quoted[0].length) };
  }
  // An unquoted key holds no ": ", so the first one starts the element's text.
  const end = body.search(/:(?: |$)/);
  if (end === -1) return { lead, key: body, quoted: false, tail: "" };
  return { lead, key: body.slice(0, end), quoted: false, tail: body.slice(end) };
}

/** A key's role, its name written as JSON when it has one, and its attributes. */
export interface KeyParts {
  readonly role: string;
  readonly written?: string;
  readonly attributes: string;
}

/** The parts of `key`, or nothing when it names no element. */
export function keyPartsOf(key: string): KeyParts | undefined {
  const parts = KEY.exec(key);
  if (parts === null) return undefined;
  const [, role = "", written, attributes = ""] = parts;
  return written === undefined ? { role, attributes } : { role, written, attributes };
}

// Playwright writes a text that needs it in double quotes, with these escapes (Playwright 1.65).
const ESCAPES = new Map([
  ["\\", "\\"],
  ['"', '"'],
  ["b", "\b"],
  ["f", "\f"],
  ["n", "\n"],
  ["r", "\r"],
  ["t", "\t"],
]);

// JavaScript counts three odd characters as spaces, which must not be lost with the plain ones.
const SPACES = /[^\S\uFEFF\u2028\u2029]+/gu;

/** `words` with one space between them and none around them, and each odd character kept. */
export const spaced = (words: string) => words.replaceAll(SPACES, " ").replaceAll(/^ | $/g, "");

/** The text Playwright wrote as `written`, with its spaces run together as a name's are. */
export function textOf(written: string): string {
  const quoted = written.length > 1 && written.startsWith('"') && written.endsWith('"');
  const text = quoted
    ? written
        .slice(1, -1)
        .replaceAll(/\\(x[0-9a-f]{2}|.)/g, (_, code: string) =>
          code.length === 3
            ? String.fromCodePoint(Number.parseInt(code.slice(1), 16))
            : (ESCAPES.get(code) ?? code),
        )
    : written;
  return spaced(text);
}

/** The spaces before `line`, or -1 for one that is empty or missing. */
export const depthOf = (line: string | undefined) => (line ?? "").search(/\S/);

export function endsAt(depths: readonly number[]): number[] {
  const ends = depths.map(() => depths.length);
  const open: { readonly index: number; readonly depth: number }[] = [];
  for (const [index, depth] of depths.entries()) {
    if (depth === -1) continue;
    for (let last = open.at(-1); last !== undefined && last.depth >= depth; last = open.at(-1)) {
      ends[last.index] = index;
      open.pop();
    }
    open.push({ index, depth });
  }
  return ends;
}

const REF = /\[ref=([a-z0-9]+)\]/;
const readName = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.String));

/** The role and the name of an element, and its ref when it has one. */
interface LineElement {
  readonly ref?: string;
  readonly seen: { readonly role: string; readonly name: string };
}

/** What `line` shows of an element. */
export function elementOf(line: string): LineElement | undefined {
  const key = partsOf(line)?.key;
  const parts = key === undefined ? undefined : keyPartsOf(key);
  if (parts === undefined) return undefined;
  const { role, written, attributes } = parts;
  const ref = REF.exec(attributes)?.[1];
  const name = written === undefined ? Option.some("") : readName(written);
  if (Option.isNone(name)) return undefined;
  const seen = { role, name: name.value };
  return ref === undefined ? { seen } : { ref, seen };
}

/** The words `line` shows itself: its name and its text. A button's tell what it does. */
export function wordsIn(line: string): string {
  const parts = partsOf(line);
  if (parts === undefined || parts.key.startsWith("/")) return "";
  const text = parts.tail.startsWith(": ") ? textOf(parts.tail.slice(2)) : "";
  const { role, name } = elementOf(line)?.seen ?? { role: "", name: "" };
  return role === "button" ? "" : spaced(`${name} ${text}`);
}
