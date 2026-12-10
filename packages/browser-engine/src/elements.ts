// The elements of a read the agent may act on, by ref, with the role and the name the guard decides
// by (ARCHITECTURE §4.4). A line that does not parse names no element, so the agent cannot act on it.
import { Option, Schema } from "effect";

/** What a read showed of an element: its role, its accessible name or "", and its groups. */
export interface Seen {
  readonly role: string;
  readonly name: string;
  /** The names of the named groups and radio groups around it, the outermost first. */
  readonly groups?: readonly string[];
  /** Whether the read shows it under a list box, a combobox or an option, named or not. */
  readonly inList?: boolean;
}

// Playwright writes each element as `- key` or `- key: text`. A key that holds ": ", " #", a brace
// or a backtick is put in single quotes, each quote inside written twice.
const LEAD = /^ *- /;
const QUOTED = /^'((?:[^']|'')*)'(?=:(?: |$)|$)/;
// The key: a role, its name written as JSON, and the attributes in brackets, the ref among them.
const KEY = /^([a-z]+)(?: ("(?:[^"\\]|\\.)*"))?((?: \[[^\]]*\])*)$/;
const REF = /\[ref=([a-z0-9]+)\]/;

const readName = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.String));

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

/** What `line` shows of an element, with its ref when it has one. */
function elementOf(line: string): { readonly ref?: string; readonly seen: Seen } | undefined {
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

// A list box, a combobox or an option holds the elements the read shows under it, named or not.
const LIST_ROLES = new Set(["combobox", "listbox", "option"]);

interface OpenGroup {
  readonly depth: number;
  readonly name: string;
}

/** An element a line of a read shows: the line's place, its depth, its ref and what it shows. */
export interface ElementLine {
  readonly index: number;
  readonly depth: number;
  readonly ref?: string;
  readonly seen: Seen;
}

/** Each element of `tree`, with what the read showed of it, in the order of its lines. */
export function elementLinesOf(tree: string): ElementLine[] {
  const found: ElementLine[] = [];
  let open: readonly OpenGroup[] = [];
  let lists: readonly number[] = [];
  for (const [index, line] of tree.split("\n").entries()) {
    const depth = line.search(/\S/);
    if (depth === -1) continue;
    open = open.filter((group) => group.depth < depth);
    lists = lists.filter((at) => at < depth);
    const element = elementOf(line);
    if (element === undefined) continue;
    const { ref, seen } = element;
    const groups = open.map((group) => group.name);
    const shown = {
      ...seen,
      ...(groups.length === 0 ? {} : { groups }),
      ...(lists.length === 0 ? {} : { inList: true }),
    };
    found.push(
      ref === undefined ? { index, depth, seen: shown } : { index, depth, ref, seen: shown },
    );
    if (GROUP_ROLES.has(seen.role) && seen.name !== "")
      open = [...open, { depth, name: seen.name }];
    if (LIST_ROLES.has(seen.role)) lists = [...lists, depth];
  }
  return found;
}

/** Each element of `tree` that has a ref, with what the read showed of it. */
export function elementsOf(tree: string): ReadonlyMap<string, Seen> {
  return new Map(
    elementLinesOf(tree).flatMap(({ ref, seen }): [string, Seen][] =>
      ref === undefined ? [] : [[ref, seen]],
    ),
  );
}
