// The elements of a read the agent may act on, by ref, with the role and the name the guard decides
// by (ARCHITECTURE §4.4). A line that does not parse names no element, so the agent cannot act on it.
import { Option, Schema } from "effect";

/** What a read showed of an element: its role, and its accessible name or "". */
export interface Seen {
  readonly role: string;
  readonly name: string;
}

// Playwright writes each element as `- key` or `- key: text`. A key that holds ": ", " #", a brace
// or a backtick is put in single quotes, each quote inside written twice.
const LINE = /^ *- (.*)$/;
const QUOTED = /^'((?:[^']|'')*)'(?::(?: |$)|$)/;
// The key: a role, its name written as JSON, and the attributes in brackets, the ref among them.
const KEY = /^([a-z]+)(?: ("(?:[^"\\]|\\.)*"))?((?: \[[^\]]*\])*)$/;
const REF = /\[ref=([a-z0-9]+)\]/;

const readName = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.String));

function keyOf(line: string): string | undefined {
  const body = LINE.exec(line)?.[1];
  if (body === undefined) return undefined;
  if (body.startsWith("'")) return QUOTED.exec(body)?.[1]?.replaceAll("''", "'");
  // An unquoted key holds no ": ", so the first one starts the element's text.
  const end = body.search(/:(?: |$)/);
  return end === -1 ? body : body.slice(0, end);
}

function elementOf(line: string): [string, Seen] | undefined {
  const key = keyOf(line);
  const parts = key === undefined ? undefined : KEY.exec(key);
  if (parts === undefined || parts === null) return undefined;
  const [, role = "", written, attributes = ""] = parts;
  const ref = REF.exec(attributes)?.[1];
  const name = written === undefined ? Option.some("") : readName(written);
  if (ref === undefined || Option.isNone(name)) return undefined;
  return [ref, { role, name: name.value }];
}

/** Each element of `tree` that has a ref, with what the read showed of it. */
export const elementsOf = (tree: string): ReadonlyMap<string, Seen> =>
  new Map(
    tree.split("\n").flatMap((line) => {
      const found = elementOf(line);
      return found === undefined ? [] : [found];
    }),
  );
