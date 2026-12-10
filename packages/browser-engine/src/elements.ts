// The elements of a read the agent may act on, by ref, with the role and the name the guard decides
// by (ARCHITECTURE §4.4). A line that does not parse names no element, so the agent cannot act on it.
import { Option, Schema } from "effect";

/** What a read showed of an element: its role, its accessible name or "", and its groups. */
export interface Seen {
  readonly role: string;
  readonly name: string;
  /** The names of the named groups and radio groups around it, the outermost first. */
  readonly groups?: readonly string[];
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

/** What `line` shows of an element, with its ref when it has one. */
function elementOf(line: string): { readonly ref?: string; readonly seen: Seen } | undefined {
  const key = keyOf(line);
  const parts = key === undefined ? undefined : KEY.exec(key);
  if (parts === undefined || parts === null) return undefined;
  const [, role = "", written, attributes = ""] = parts;
  const ref = REF.exec(attributes)?.[1];
  const name = written === undefined ? Option.some("") : readName(written);
  if (Option.isNone(name)) return undefined;
  const seen = { role, name: name.value };
  return ref === undefined ? { seen } : { ref, seen };
}

// A group the read names, as "Date of birth" over "Day", names the elements under it too: each
// role a form groups its fields in, named by its author alone. A row, a cell or a list's item takes
// its name from what it holds, and a landmark, an article or a menu groups a page, so none counts.
// A line's depth is the spaces before its dash.
const GROUP_ROLES = new Set([
  "alertdialog",
  "combobox",
  "dialog",
  "form",
  "grid",
  "group",
  "list",
  "listbox",
  "radiogroup",
  "region",
  "search",
  "table",
  "tabpanel",
  "treegrid",
]);

interface OpenGroup {
  readonly depth: number;
  readonly name: string;
}

/** Each element of `tree` that has a ref, with what the read showed of it. */
export function elementsOf(tree: string): ReadonlyMap<string, Seen> {
  const found = new Map<string, Seen>();
  let open: readonly OpenGroup[] = [];
  for (const line of tree.split("\n")) {
    const depth = line.search(/\S/);
    if (depth === -1) continue;
    open = open.filter((group) => group.depth < depth);
    const element = elementOf(line);
    if (element === undefined) continue;
    const { ref, seen } = element;
    const groups = open.map((group) => group.name);
    if (ref !== undefined) found.set(ref, groups.length === 0 ? seen : { ...seen, groups });
    if (GROUP_ROLES.has(seen.role) && seen.name !== "")
      open = [...open, { depth, name: seen.name }];
  }
  return found;
}
