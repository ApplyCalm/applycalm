// What the person put in a field only they fill stays out of the agent's reads (README; ARCHITECTURE
// §4.4): a read shows each field's value, a password's too. A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import type { Page } from "playwright-core";
import { controlOf } from "./control.ts";
import { type ElementLine, elementLinesOf, keyPartsOf, partsOf } from "./elements.ts";
import { isSensitive } from "./guard/sensitive.ts";
import { BATCH, withElement } from "./links.ts";

// What a read shows for the value of a field of the person's. Playwright quotes a page's own text
// when it starts with "[", so no page writes it.
const HIDDEN = "[hidden]";

// The roles of a field whose value the read writes as its text, and of one that is a choice.
const VALUE_ROLES = new Set([
  "textbox",
  "searchbox",
  "spinbutton",
  "combobox",
  "listbox",
  "slider",
]);
const CHOICE_ROLES = new Set([
  "checkbox",
  "radio",
  "switch",
  "option",
  "menuitemcheckbox",
  "menuitemradio",
]);
// The attributes that show what was chosen. Any marker in their place would tell the choice.
const CHOSEN = / \[(?:checked(?:=mixed)?|selected)\]/g;
// The text of an element with an empty value.
const EMPTY = ': ""';

/** A field of a read that holds a value or a choice, and the index past the last line under it. */
export interface Field extends ElementLine {
  readonly end: number;
}

/** Whether `line` shows a value or a choice. A prop, as a field's /placeholder, shows neither. */
function showsValue(line: string): boolean {
  const parts = partsOf(line);
  if (parts === undefined) return line.trim() !== "";
  if (parts.key.startsWith("/")) return false;
  if (parts.tail.startsWith(": ") && parts.tail !== EMPTY) return true;
  return (keyPartsOf(parts.key)?.attributes ?? "").search(CHOSEN) !== -1;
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

/**
 * Each field of `tree` that holds a value or a choice. A choice inside such a field is that field's,
 * as an option is its list's, but a field that takes a value is read on its own anywhere.
 */
export function fieldsOf(tree: string): Field[] {
  const lines = tree.split("\n");
  const ends = endsOf(lines);
  // How many lines before each index show a value, so a field's lines are counted at once.
  const before = [0];
  for (const line of lines) before.push((before.at(-1) ?? 0) + (showsValue(line) ? 1 : 0));
  const fields: Field[] = [];
  // The index past the lines of the outermost field found, so a line before it is inside one.
  let outer = 0;
  for (const element of elementLinesOf(tree)) {
    const { role } = element.seen;
    const inside = element.index < outer;
    if (!VALUE_ROLES.has(role) && (inside || !CHOICE_ROLES.has(role))) continue;
    const end = ends[element.index] ?? lines.length;
    if ((before[end] ?? 0) === (before[element.index] ?? 0)) continue;
    fields.push({ ...element, end });
    if (!inside) outer = end;
  }
  return fields;
}

/** `line` under a field of the person's, with its value hidden and its choice left out. */
function hiddenLine(line: string): string {
  const parts = partsOf(line);
  if (parts === undefined) {
    const depth = line.search(/\S/);
    return depth === -1 ? line : `${line.slice(0, depth)}- text: ${HIDDEN}`;
  }
  if (parts.key.startsWith("/")) return line;
  const key = keyPartsOf(parts.key);
  if (key === undefined) return `${parts.lead}text: ${HIDDEN}`;
  const name = key.written === undefined ? "" : ` ${key.written}`;
  const written = `${key.role}${name}${key.attributes.replaceAll(CHOSEN, "")}`;
  const tail = parts.tail.startsWith(": ") && parts.tail !== EMPTY ? `: ${HIDDEN}` : parts.tail;
  const shown = parts.quoted ? `'${written.replaceAll("'", "''")}'` : written;
  return `${parts.lead}${shown}${tail}`;
}

/** `tree` with the values and choices of `theirs` hidden, every line and element kept. */
export function hiddenIn(tree: string, theirs: readonly Field[]): string {
  const lines = tree.split("\n");
  const hide = lines.map(() => false);
  for (const field of theirs) hide.fill(true, field.index, field.end);
  return lines.map((line, index) => (hide[index] === true ? hiddenLine(line) : line)).join("\n");
}

/**
 * Whether `field` is one only the person fills, or nothing when its element went while it was read.
 * A field the read gives no ref, as one under another element is, hides its value, which may be a
 * password's.
 */
async function isPersons(tab: Page, field: Field): Promise<boolean | undefined> {
  if (field.ref === undefined) return VALUE_ROLES.has(field.seen.role) || isSensitive(field.seen);
  const lookup = await withElement(tab, field.ref, (element) => controlOf(element, field.seen));
  return lookup.gone ? undefined : isSensitive(lookup.value);
}

/**
 * `tree`, read from `tab`, with what the person put in each field only they fill hidden, or nothing
 * when one of its fields went while it was read.
 */
export async function hideValues(tab: Page, tree: string): Promise<string | undefined> {
  const fields = fieldsOf(tree);
  const theirs: Field[] = [];
  for (let start = 0; start < fields.length; start += BATCH) {
    const batch = fields.slice(start, start + BATCH);
    const found = await Promise.all(batch.map((field) => isPersons(tab, field)));
    if (found.includes(undefined)) return undefined;
    theirs.push(...batch.filter((_, index) => found[index] === true));
  }
  return hiddenIn(tree, theirs);
}
