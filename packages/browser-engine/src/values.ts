// What the person put in a field only they fill stays out of the agent's reads (README; ARCHITECTURE
// §4.4): a read shows each field's value, a password's too. A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import type { Page } from "playwright-core";
import { controlOf } from "./control.ts";
import {
  type ElementLine,
  elementLinesOf,
  type KeyParts,
  keyPartsOf,
  type LineParts,
  partsOf,
  type Seen,
} from "./elements.ts";
import { isSensitive } from "./guard/sensitive.ts";
import { BATCH, withElement } from "./links.ts";

// The roles of a field whose value the read writes as its text.
const VALUE_ROLES = new Set([
  "textbox",
  "searchbox",
  "spinbutton",
  "combobox",
  "listbox",
  "slider",
]);
// The roles of a choice, and those Playwright marks chosen on their own line only, as a calendar's
// day, a tab or a toggle button (Playwright 1.65).
const CHOICE_ROLES = new Set([
  "checkbox",
  "radio",
  "switch",
  "option",
  "menuitemcheckbox",
  "menuitemradio",
]);
const MARKED_ROLES = new Set([
  "button",
  "columnheader",
  "gridcell",
  "row",
  "rowheader",
  "tab",
  "treeitem",
]);
const isChoice = (role: string) => CHOICE_ROLES.has(role) || MARKED_ROLES.has(role);
// The attributes that show what was chosen. Any marker in their place would tell the choice.
const CHOSEN = / \[(?:checked(?:=mixed)?|selected|pressed(?:=mixed)?)\]/g;
// The focus, which on a choice tells the choice, as in a list that selects what it focuses. A
// button's focus chooses nothing.
const FOCUS = " [active]";
const takesFocusAsChoice = (role: string) => isChoice(role) && role !== "button";
// The text of an element with an empty value.
const EMPTY = ': ""';
// What a read shows for the value of a field of the person's. Playwright quotes a page's own text
// when it starts with "[", so no page writes it.
const HIDDEN = "[hidden]";
// The tags whose value Playwright writes as their text, whatever role the page gives them.
const INPUTS = new Set(["INPUT", "TEXTAREA"]);

/** A field of a read that holds a value or a choice, and the index past the last line under it. */
export interface Field extends ElementLine {
  readonly end: number;
  /** "value" for a field whose value the read writes, "choice" for one it marks chosen. */
  readonly holds: "value" | "choice";
  /** What the read showed of each choice inside a field that takes a value. */
  readonly choices: readonly Seen[];
  /** True for a line that is a field only when the page's element is an input or a text area. */
  readonly asInput?: true;
}

/** Whether `key` shows a choice made: a mark, or the focus on a choice. */
const isChosen = (key: KeyParts) =>
  key.attributes.search(CHOSEN) !== -1 ||
  (takesFocusAsChoice(key.role) && key.attributes.includes(FOCUS));

/** Whether `line` shows a choice made. */
function chosenIn(line: string): boolean {
  const key = partsOf(line)?.key;
  const parts = key === undefined ? undefined : keyPartsOf(key);
  return parts !== undefined && isChosen(parts);
}

/** Whether `line` shows a value or a choice. A prop, as a field's /placeholder, shows neither. */
function showsValue(line: string): boolean {
  const parts = partsOf(line);
  if (parts === undefined) return line.trim() !== "";
  if (parts.key.startsWith("/")) return false;
  if (parts.tail.startsWith(": ") && parts.tail !== EMPTY) return true;
  return chosenIn(line);
}

/** The index past the last line under each line of `lines`, in one pass. */
function endsOf(lines: readonly string[]): number[] {
  const ends = lines.map(() => lines.length);
  const open: { readonly index: number; readonly depth: number }[] = [];
  for (const [index, line] of lines.entries()) {
    const depth = line.search(/\S/);
    if (depth === -1) continue;
    for (let last = open.at(-1); last !== undefined && last.depth >= depth; last = open.at(-1)) {
      ends[last.index] = index;
      open.pop();
    }
    open.push({ index, depth });
  }
  return ends;
}

/** How many lines before each index of `lines` pass `test`, so a field's lines are counted at once. */
function countsOf(lines: readonly string[], test: (line: string) => boolean): number[] {
  const before = [0];
  for (const line of lines) before.push((before.at(-1) ?? 0) + (test(line) ? 1 : 0));
  return before;
}

/**
 * What a line in `role` holds when it is a field: a field that takes a value is one anywhere, and a
 * choice is one outside any field, as an option is its list's.
 */
function holdsOf(role: string, inside: boolean): Field["holds"] | undefined {
  if (VALUE_ROLES.has(role)) return "value";
  return !inside && isChoice(role) ? "choice" : undefined;
}

/**
 * Each field of `tree` that holds a value or a choice made: one that takes a value and shows one,
 * or a choice marked chosen. Each field that takes a value keeps what the read
 * showed of each choice inside it.
 */
export function fieldsOf(tree: string): Field[] {
  const lines = tree.split("\n");
  const ends = endsOf(lines);
  const values = countsOf(lines, showsValue);
  const chosen = countsOf(lines, chosenIn);
  const fields: Field[] = [];
  // The fields that take a value whose lines are open, each with the choices found inside it.
  let open: { readonly end: number; readonly choices: Seen[] }[] = [];
  // The index past the lines of the outermost field found, so a line before it is inside one.
  let outer = 0;
  for (const element of elementLinesOf(tree)) {
    const { index, seen } = element;
    open = open.filter((field) => field.end > index);
    if (isChoice(seen.role)) for (const field of open) field.choices.push(seen);
    const holds = holdsOf(seen.role, index < outer);
    const end = ends[index] ?? lines.length;
    // A choice is one on its own line, so a row around a chosen day is none.
    const [counts, last] = holds === "value" ? [values, end] : [chosen, index + 1];
    if (holds === undefined || (counts[last] ?? 0) === (counts[index] ?? 0)) continue;
    const choices: Seen[] = [];
    fields.push({ ...element, end, holds, choices });
    if (holds === "value") open.push({ end, choices });
    if (index >= outer) outer = end;
  }
  return fields;
}

/** How a line under a field of the person's is hidden: all it holds, or the choice it shows. */
type Hide = Field["holds"];

/**
 * `line`, with what it holds hidden as `hide` says when it is under a field of the person's, and
 * named `name` when its name held what the person put in a field of theirs.
 */
function hiddenLine(line: string, hide: Hide | undefined, name: string | undefined): string {
  const parts = partsOf(line);
  const depth = line.search(/\S/);
  const all = hide === "value";
  if (parts === undefined)
    return all && depth !== -1 ? `${line.slice(0, depth)}- text: ${HIDDEN}` : line;
  if (parts.key.startsWith("/")) return line;
  const key = keyPartsOf(parts.key);
  if (key === undefined) return all ? `${parts.lead}text: ${HIDDEN}` : line;
  const focus = takesFocusAsChoice(key.role) ? FOCUS : "";
  const attributes =
    hide === undefined ? key.attributes : key.attributes.replaceAll(CHOSEN, "").replace(focus, "");
  const shows = all && parts.tail.startsWith(": ") && parts.tail !== EMPTY;
  return lineOf(parts, { ...key, attributes }, name, shows ? `: ${HIDDEN}` : parts.tail);
}

/** A line with its lead, its key's parts, its name when it changed, and its tail. */
function lineOf(parts: LineParts, key: KeyParts, name: string | undefined, tail: string): string {
  const written = name === undefined ? key.written : JSON.stringify(name);
  const shown = `${key.role}${written === undefined ? "" : ` ${written}`}${key.attributes}`;
  return `${parts.lead}${parts.quoted ? `'${shown.replaceAll("'", "''")}'` : shown}${tail}`;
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

/** The text Playwright wrote as `written`, with its spaces run together as a name's are. */
function textOf(written: string): string {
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
  return text.replaceAll(/\s+/g, " ").trim();
}

/** What `line`, under the field of the person's named `own` that takes a value, shows of it. */
function secretsOf(line: string, own: string): string[] {
  const parts = partsOf(line);
  if (parts === undefined) return [textOf(line)];
  if (parts.key.startsWith("/")) return [];
  const key = keyPartsOf(parts.key);
  const text = parts.tail.startsWith(": ") ? textOf(parts.tail.slice(2)) : "";
  const choice = key !== undefined && isChosen(key) ? textOf(key.written ?? "") : "";
  // A choice that reads as its field's own name, as a first option "Day" in a list named "Day", is
  // the list's word for no choice yet.
  return [text, choice === own.replaceAll(/\s+/g, " ").trim() ? "" : choice];
}

// A letter, a mark or a digit, which a word of the person's in a name has on neither side.
const WORD = /[\p{L}\p{M}\p{N}]/u;

/** Where `secret` first stands as a whole word in `name` before `limit`, or `limit`. */
function firstWhole(name: string, secret: string, limit: number): number {
  for (let at = name.indexOf(secret); at !== -1 && at < limit; at = name.indexOf(secret, at + 1))
    if (!WORD.test(name.charAt(at - 1)) && !WORD.test(name.charAt(at + secret.length))) return at;
  return limit;
}

/** `name` up to the first word of the person's it holds, ended with [hidden], or nothing. */
function cutName(name: string, secrets: readonly string[]): string | undefined {
  const first = secrets.reduce((limit, secret) => firstWhole(name, secret, limit), name.length);
  return first === name.length ? undefined : `${name.slice(0, first)}${HIDDEN}`;
}

/**
 * The lines whose names may hold what the person put in a field of theirs, as a label around it
 * does, by index, each with its name cut before the first word of theirs it holds: the names of
 * the person's fields that take a value and of each line around a field of theirs.
 */
function cutNames(tree: string, theirs: readonly Field[], secrets: readonly string[]) {
  const lines = tree.split("\n");
  const ends = endsOf(lines);
  // How many fields of theirs start before each index.
  const starts = new Set(theirs.map(({ index }) => index));
  const before = [0];
  for (const index of lines.keys()) before.push((before.at(-1) ?? 0) + (starts.has(index) ? 1 : 0));
  const own = new Set(theirs.flatMap(({ index, holds }) => (holds === "value" ? [index] : [])));
  const cut = new Map<number, string>();
  for (const { index, seen } of elementLinesOf(tree)) {
    const end = ends[index] ?? lines.length;
    const around = (before[end] ?? 0) > (before[index + 1] ?? 0);
    const name = own.has(index) || around ? cutName(seen.name, secrets) : undefined;
    if (name !== undefined) cut.set(index, name);
  }
  return cut;
}

/**
 * `tree` with the values and choices of `theirs` hidden, every line and element kept. A name
 * that holds what the person put in a field of theirs ends in [hidden] where that starts.
 */
export function hiddenIn(tree: string, theirs: readonly Field[]): string {
  const lines = tree.split("\n");
  const hide: (Hide | undefined)[] = lines.map(() => undefined);
  for (const field of theirs)
    if (field.holds === "choice") hide.fill("choice", field.index, field.end);
  for (const field of theirs)
    if (field.holds === "value") hide.fill("value", field.index, field.end);
  // The name of the nearest field of theirs that takes a value around each line.
  const owners: (string | undefined)[] = lines.map(() => undefined);
  for (const field of theirs)
    if (field.holds === "value") owners.fill(field.seen.name, field.index, field.end);
  const secrets = lines.flatMap((line, index) => {
    const own = owners[index];
    return own === undefined ? [] : secretsOf(line, own);
  });
  const names = cutNames(
    tree,
    theirs,
    [...new Set(secrets)].filter((secret) => secret !== ""),
  );
  return lines
    .map((line, index) => {
      const [how, name] = [hide[index], names.get(index)];
      return how === undefined && name === undefined ? line : hiddenLine(line, how, name);
    })
    .join("\n");
}

/**
 * Each line of `tree` with a ref that shows a text and has nothing under it, in a role that takes
 * no value: Playwright writes an input's or a text area's value as its text whatever role the page
 * gives it (Playwright 1.65), so each is a field when the page's element is one of those.
 */
export function possibleInputsOf(tree: string): Field[] {
  const lines = tree.split("\n");
  const ends = endsOf(lines);
  return elementLinesOf(tree).flatMap((element): Field[] => {
    const { index, ref, seen } = element;
    const tail = partsOf(lines[index] ?? "")?.tail ?? "";
    const alone = (ends[index] ?? lines.length) === index + 1;
    const shows = tail.startsWith(": ") && tail !== EMPTY;
    if (ref === undefined || VALUE_ROLES.has(seen.role) || !alone || !shows) return [];
    return [{ ...element, end: index + 1, holds: "value", choices: [], asInput: true }];
  });
}

/**
 * Whether the read alone shows that `field` is the person's, or the ref to ask the page about.
 * A field found theirs before in the document stays theirs, as a password the page then shows as
 * text does. A field the read gives no ref, as one the pointer cannot reach, hides its value, which
 * may be a password's. A list with no name may be one a box of theirs shows apart from itself.
 */
export function fromRead(
  field: Field,
  found: ReadonlySet<string>,
): boolean | { readonly ask: string } {
  const { ref, seen } = field;
  if (field.choices.some((choice) => isSensitive(choice))) return true;
  if (ref === undefined) return field.holds === "value" || isSensitive(seen);
  if (found.has(ref)) return true;
  if (seen.role === "listbox" && seen.name === "") return true;
  return { ask: ref };
}

/** Whether `field` is one only the person fills, or nothing when its element went while it was read. */
async function isPersons(
  tab: Page,
  field: Field,
  found: ReadonlySet<string>,
): Promise<boolean | undefined> {
  const read = fromRead(field, found);
  if (typeof read === "boolean") return read;
  const lookup = await withElement(tab, read.ask, (element) => controlOf(element, field.seen));
  if (lookup.gone) return undefined;
  if (field.asInput === true && !INPUTS.has(lookup.value.tag)) return false;
  return isSensitive(lookup.value);
}

/** What the page shows of an input or a text area, which each have a type. */
interface InputNode {
  readonly type?: string;
  readonly getAttribute: (name: string) => string | null;
}

/**
 * Whether a frame of `tab` holds an input or a text area whose role attribute names a role that
 * takes no value, as role="group" does. Only then may a line of another role be one.
 */
async function rolesOverInputs(tab: Page): Promise<boolean> {
  const found = await Promise.all(
    tab
      .frames()
      .map((frame) =>
        frame
          .locator("input[role], textarea[role]")
          .evaluateAll(
            (nodes: InputNode[], roles: string[]) =>
              nodes.some(
                (node) =>
                  !["checkbox", "radio", "file"].includes(node.type ?? "") &&
                  !roles.includes((node.getAttribute("role") ?? "").trim().toLowerCase()),
              ),
            [...VALUE_ROLES],
          ),
      ),
  );
  return found.includes(true);
}

/**
 * `tree`, read from `tab`, with what the person put in each field only they fill hidden, or nothing
 * when one of its fields went while it was read. `found` holds the refs of the fields found theirs
 * in the document, and gains those found now.
 */
export async function hideValues(
  tab: Page,
  tree: string,
  found: Set<string>,
): Promise<string | undefined> {
  const inputs = (await rolesOverInputs(tab)) ? possibleInputsOf(tree) : [];
  const fields = [...fieldsOf(tree), ...inputs];
  const theirs: Field[] = [];
  for (let start = 0; start < fields.length; start += BATCH) {
    const batch = fields.slice(start, start + BATCH);
    const persons = await Promise.all(batch.map((field) => isPersons(tab, field, found)));
    if (persons.includes(undefined)) return undefined;
    theirs.push(...batch.filter((_, index) => persons[index] === true));
  }
  for (const { ref } of theirs) if (ref !== undefined) found.add(ref);
  return hiddenIn(tree, theirs);
}
