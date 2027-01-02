// What the person put in a field only they fill stays out of the agent's reads (README; ARCHITECTURE
// §4.4): a read shows each field's value, a password's too. A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import { answersInside } from "./answers-inside.ts";
import { type ElementLine, elementLinesOf, type Seen } from "./elements.ts";
import {
  elementOf,
  type KeyParts,
  keyPartsOf,
  type LineParts,
  partsOf,
  textOf,
} from "./read-line.ts";
import { isPersonsField } from "./guard/odd.ts";
import { runOf, standsIn } from "./text-box.ts";
import { isAnswerIn } from "./unpicked.ts";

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
// The fields whose choices are their options.
export const LISTS: ReadonlySet<string> = new Set(["combobox", "listbox"]);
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

/** A field of a read that holds a value or a choice, and the index past the last line under it. */
export interface Field extends ElementLine {
  readonly end: number;
  /** "value" for a field whose value the read writes, "choice" for one it marks chosen. */
  readonly holds: "value" | "choice";
  /** What the read showed of each choice inside a field that takes a value. */
  readonly choices: readonly Seen[];
  /** True for a line that is a field only when the page's element is an input or a text area. */
  readonly asInput?: true;
  /**
   * True for a field that may be named by all its value, as a label that holds only it names it, so
   * the read shows no value: the page says whether it holds one.
   */
  readonly named?: true;
  /**
   * True for one that may be named by its value and shows another, as a list the page draws may be
   * named by its answer in other words.
   */
  readonly shows?: true;
  /** What of its name the read hides, for a button that shows an answer. */
  readonly hides?: readonly string[];
  /** The texts in a box the page builds itself, which the read may leave out (text-box.ts). */
  readonly texts?: readonly string[];
  /** True for such a box whose page named it anew since the read, so its name may hold a text. */
  readonly renamed?: true;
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
export function endsOf(lines: readonly string[]): number[] {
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
 * or a choice marked chosen. A list may also show one by a name inside it. Each field that takes a value
 * keeps what the read showed of each choice chosen inside it, since one left unchosen tells nothing
 * of the person.
 */
export function fieldsOf(tree: string): Field[] {
  const lines = tree.split("\n");
  const ends = endsOf(lines);
  const values = countsOf(lines, showsValue);
  const chosen = countsOf(lines, chosenIn);
  const answered = new Set(answersInside(tree).map(({ list }) => list));
  const fields: Field[] = [];
  // The fields that take a value whose lines are open, each with the choices found inside it.
  let open: { readonly end: number; readonly choices: Seen[] }[] = [];
  // Each element that takes a value whose lines are open, so a choice whose nearest one is a list
  // is one of the list's options. A choice inside a text box, or a chosen row, cell, tab or button,
  // is a field of its own, which the page is asked about by its ref.
  let holders: { readonly end: number; readonly list: boolean }[] = [];
  for (const element of elementLinesOf(tree)) {
    const { index, seen } = element;
    open = open.filter((field) => field.end > index);
    holders = holders.filter((holder) => holder.end > index);
    if (isChoice(seen.role) && chosenIn(lines[index] ?? ""))
      for (const field of open) field.choices.push(seen);
    const holds = holdsOf(seen.role, holders.at(-1)?.list === true);
    const end = ends[index] ?? lines.length;
    // A frame's choices are its own page's, which no list outside it holds.
    if (VALUE_ROLES.has(seen.role) || seen.role === "iframe")
      holders.push({ end, list: LISTS.has(seen.role) });
    // A choice is one on its own line, so a row around a chosen day is none.
    const [counts, last] = holds === "value" ? [values, end] : [chosen, index + 1];
    const shows = (counts[last] ?? 0) > (counts[index] ?? 0);
    if (holds === undefined || !(shows || answered.has(index))) continue;
    const choices: Seen[] = [];
    fields.push({ ...element, end, holds, choices });
    if (holds === "value") open.push({ end, choices });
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

/**
 * What `line`, under the field of the person's named `own` that takes a value, shows of it. A
 * choice in `unchosen` is one that field, a list of the page's, says is no choice yet.
 */
function secretsOf(line: string, own: string, unchosen: ReadonlySet<string>): string[] {
  const parts = partsOf(line);
  if (parts === undefined) return [textOf(line)];
  if (parts.key.startsWith("/")) return [];
  const key = keyPartsOf(parts.key);
  const text = parts.tail.startsWith(": ") ? textOf(parts.tail.slice(2)) : "";
  const choice = key !== undefined && isChosen(key) ? textOf(key.written ?? "") : "";
  // A choice that reads as its field's own name, as a first option "Day" in a list named "Day", is
  // the list's word for no choice yet.
  const none = choice === own.replaceAll(/\s+/g, " ").trim() || unchosen.has(choice);
  return [text, none ? "" : choice];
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
export function cutName(name: string, secrets: readonly string[]): string | undefined {
  const first = secrets.reduce((limit, secret) => firstWhole(name, secret, limit), name.length);
  return first === name.length ? undefined : `${name.slice(0, first)}${HIDDEN}`;
}

/**
 * The lines whose names may hold what the person put in a field of theirs, as a label around it
 * does, by index, each with its name cut before the first word of theirs it holds: the names of
 * the person's fields that take a value, of each line around a field of theirs, and of what a list of
 * theirs holds.
 */
function cutNames(
  tree: string,
  { theirs, owners }: { theirs: readonly Field[]; owners: readonly (Field | undefined)[] },
  secrets: readonly string[],
) {
  const lines = tree.split("\n");
  const ends = endsOf(lines);
  // How many fields of theirs start before each index.
  const starts = new Set(theirs.map(({ index }) => index));
  const before = [0];
  for (const index of lines.keys()) before.push((before.at(-1) ?? 0) + (starts.has(index) ? 1 : 0));
  const own = new Set(theirs.flatMap(({ index, holds }) => (holds === "value" ? [index] : [])));
  const cut = new Map<number, string>();
  let optionEnd = 0;
  for (const { index, seen } of elementLinesOf(tree)) {
    const end = ends[index] ?? lines.length;
    if (seen.role === "option") optionEnd = Math.max(optionEnd, end);
    const around = (before[end] ?? 0) > (before[index + 1] ?? 0);
    // What presses something in a list may name its answer, as "Remove 1990" does. An option and
    // what stands in it tell nothing by their names, and one cut would tell the choice.
    const holds = index >= optionEnd && LISTS.has(owners[index]?.seen.role ?? "");
    const presses = seen.role === "button" || !isChoice(seen.role);
    const name =
      own.has(index) || around || (holds && presses) ? cutName(seen.name, secrets) : undefined;
    if (name !== undefined) cut.set(index, name);
  }
  return cut;
}

/**
 * `tree` with the values and choices of `theirs` hidden, every element kept. A name that holds
 * what the person put in a field of theirs ends in [hidden] where that starts, and a field of theirs
 * named by its value reads a hidden value, as a filled one does. `unchosen` holds, by a list's
 * ref, the chosen options that list says are no choice yet, as its first "Day" is, and `answers`
 * the places of the parts inside lists whose names are their answers.
 */
export function hiddenIn(
  tree: string,
  theirs: readonly Field[],
  unchosen: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
  answers: ReadonlySet<number> = new Set(),
): string {
  const lines = tree.split("\n");
  const hide: (Hide | undefined)[] = lines.map(() => undefined);
  for (const field of theirs)
    if (field.holds === "choice") hide.fill("choice", field.index, field.end);
  for (const field of theirs)
    if (field.holds === "value") hide.fill("value", field.index, field.end);
  // The nearest field of theirs that takes a value around each line.
  const owners: (Field | undefined)[] = lines.map(() => undefined);
  for (const field of theirs.toSorted((one, other) => one.index - other.index))
    if (field.holds === "value") owners.fill(field, field.index, field.end);
  const secrets = lines.flatMap((line, index) => {
    const owner = owners[index];
    if (owner === undefined) return [];
    const none = owner.ref === undefined ? undefined : unchosen.get(owner.ref);
    return secretsOf(line, owner.seen.name, none ?? new Set());
  });
  const byIndex = new Map(theirs.map((field) => [field.index, field]));
  // A part named as its list is names the question where the list's name does.
  const picked = answersInside(tree).filter(({ index, list, seen }) => {
    const field = byIndex.get(list);
    const asks = field?.named !== true && field?.seen.name === seen.name;
    return field !== undefined && answers.has(index) && !asks;
  });
  secrets.push(...picked.map(({ seen }) => seen.name));
  for (const { named, hides, seen, texts = [] } of theirs)
    secrets.push(...(hides ?? (named === true ? [seen.name] : [])), ...texts);
  const names = cutNames(
    tree,
    { theirs, owners },
    [...new Set(secrets)].filter((secret) => secret !== ""),
  );
  for (const { index } of picked) names.set(index, HIDDEN);
  for (const index of boxNames(tree, theirs)) names.set(index, HIDDEN);
  const filled = filledLines(lines, theirs);
  return lines
    .map((line, index) => {
      const [how, name] = [hide[index], names.get(index)];
      const shown = how === undefined && name === undefined ? line : hiddenLine(line, how, name);
      return `${shown}${filled.get(index) ?? ""}`;
    })
    .join("\n");
}

/** `tree` with each line that shows one of `texts`, in its text or its name, hidden. */
export function withoutTexts(tree: string, texts: readonly string[]): string {
  const runs = texts.map(runOf).filter((run) => run !== "");
  const holds = (words: string) => runs.some((run) => runOf(words).includes(run));
  if (runs.length === 0) return tree;
  return tree
    .split("\n")
    .map((line) => {
      const { key = "", tail } = partsOf(line) ?? {};
      const inName = holds(elementOf(line)?.seen.name ?? key);
      const inText = holds(tail === undefined ? line : textOf(tail.replace(/^: /, "")));
      return inName || inText ? hiddenLine(line, "value", inName ? HIDDEN : undefined) : line;
    })
    .join("\n");
}

/**
 * The places of the names that may hold what stands in a box the page builds itself: its own and
 * those in it. Such a name goes as a whole, as a cut one may show the rest, and with the name of one
 * choice those of all in its box go, as it alone would tell the answer.
 */
function boxNames(tree: string, theirs: readonly Field[]): number[] {
  const boxes = theirs.filter(({ texts = [] }) => texts.length > 0);
  if (boxes.length === 0) return [];
  const named = elementLinesOf(tree).flatMap(({ index, seen: { name, role } }) => {
    const box = boxes.find((one) => one.index <= index && index < one.end);
    if (box === undefined || name === "") return [];
    const isOld = box.index === index && box.renamed === true;
    const holds = isOld || standsIn(name, box.texts ?? []);
    return [{ index, box, holds, chooses: isChoice(role) }];
  });
  const told = new Set(named.flatMap(({ box, holds, chooses }) => (holds && chooses ? [box] : [])));
  return named.flatMap(({ index, box, holds, chooses }) =>
    holds || (chooses && told.has(box)) ? [index] : [],
  );
}

/**
 * What each field of `theirs` named by its value, or a box the page builds itself that holds text,
 * with no other on show, adds to its last line, so it reads a hidden value: a value of its own, or a
 * text line after the lines under it.
 */
function filledLines(lines: readonly string[], theirs: readonly Field[]): Map<number, string> {
  const filled = new Map<number, string>();
  const shown = countsOf(lines, showsValue);
  for (const { index, end, named, texts = [] } of theirs) {
    if ((named !== true && texts.length === 0) || (shown[end] ?? 0) > (shown[index] ?? 0)) continue;
    const depth = (lines[index] ?? "").search(/\S/);
    const text = `\n${" ".repeat(depth + 2)}- text: ${HIDDEN}`;
    filled.set(end - 1, end === index + 1 ? `: ${HIDDEN}` : text);
  }
  return filled;
}

/**
 * Each line of `tree` with a ref that shows a text and has nothing under it, in a role that takes
 * no value: Playwright writes an input's or a text area's value as its text whatever role the page
 * gives it (Playwright 1.65), so each is a field when the page's element is one of those. Only a
 * line in one of `roles`, the roles the page gives its inputs and text areas, may be one, or one
 * whose ref `found` holds with its role and name, as a password the page turned into a button.
 */
export function possibleInputsOf(
  tree: string,
  roles: ReadonlySet<string>,
  found: ReadonlyMap<string, string>,
): Field[] {
  const lines = tree.split("\n");
  const ends = endsOf(lines);
  return elementLinesOf(tree).flatMap((element): Field[] => {
    const { index, ref, seen } = element;
    const tail = partsOf(lines[index] ?? "")?.tail ?? "";
    const alone = (ends[index] ?? lines.length) === index + 1;
    const shows = tail.startsWith(": ") && tail !== EMPTY;
    if (ref === undefined || !alone || !shows) return [];
    const other = !VALUE_ROLES.has(seen.role) && roles.has(seen.role);
    if (!other && found.get(ref) !== keyOf(seen)) return [];
    return [{ ...element, end: index + 1, holds: "value", choices: [], asInput: true }];
  });
}

/**
 * Each line of `tree` with a ref in `refs`, those of boxes found the person's, in a role that takes no
 * value.
 */
export const turnedOf = (tree: string, refs: ReadonlySet<string>): Field[] => {
  const ends = endsOf(tree.split("\n"));
  return elementLinesOf(tree).flatMap((element): Field[] => {
    const { index, ref = "", seen } = element;
    if (!refs.has(ref) || VALUE_ROLES.has(seen.role)) return [];
    return [{ ...element, end: ends[index] ?? index + 1, holds: "value", choices: [] }];
  });
};

/**
 * Each line of `tree` that shows no value and may be a field named by all its value: Playwright
 * writes no value for a field whose name is all of it (Playwright 1.65), as a label that holds only
 * the field names it. One with a ref in a role that takes a value may be, whatever its name, or with
 * none where `said` holds its ref, as words around it say what it asks: the person may have typed on
 * since the read, which writes no text that stands right in a box the page builds itself. One in
 * another of `roles`, the roles the page gives its inputs and text areas, or with no ref, may be when
 * its name is one of `values`, the values in those inputs and text areas. A list the page draws may be named by its answer beside another text
 * it shows, and one with no ref is when it is the person's by the read.
 */
export function valueNamesOf(
  tree: string,
  values: ReadonlySet<string>,
  roles: ReadonlySet<string>,
  said: ReadonlySet<string> = new Set(),
): Field[] {
  const lines = tree.split("\n");
  const ends = endsOf(lines);
  const shown = countsOf(lines, showsValue);
  return elementLinesOf(tree).flatMap((element): Field[] => {
    const { index, ref, seen } = element;
    const end = ends[index] ?? lines.length;
    const empty = (shown[end] ?? 0) === (shown[index] ?? 0);
    const takes = VALUE_ROLES.has(seen.role);
    const asked = takes && ref !== undefined && (seen.name !== "" || said.has(ref));
    // The options of a <select> stand right under it.
    const drawn = LISTS.has(seen.role) && !/^ *- option\b/.test(lines[index + 1] ?? "");
    const answers = drawn && isAnswerIn(seen.name, seen);
    const untold = answers && ref === undefined && isPersonsField(seen);
    const may = asked || untold || ((takes || roles.has(seen.role)) && values.has(seen.name));
    if (!(empty || answers) || !may) return [];
    const field = { ...element, end, holds: "value", choices: [], named: true } as const;
    return [empty ? field : { ...field, shows: true }];
  });
}

/**
 * `theirs` with each field of `fields` that takes a value around a choice of theirs, as its value
 * may tell that choice.
 */
export function withHolders(fields: readonly Field[], theirs: readonly Field[]): Field[] {
  const choices = theirs.filter((field) => field.holds === "choice");
  const around = (field: Field) =>
    choices.some((choice) => choice.index > field.index && choice.index < field.end);
  const holders = fields.filter(
    (field) => field.holds === "value" && !theirs.includes(field) && around(field),
  );
  return [...theirs, ...holders];
}

/** What a ref found the person's names: Playwright keeps a ref while its role and name stay. */
export const keyOf = (seen: Seen) => `${seen.role}\n${seen.name}`;

/**
 * Whether the read alone shows that `field` is the person's, or the ref to ask the page about.
 * A field found theirs before in the document stays theirs while its ref names the same role and
 * name, as a password the page then shows as text does. A field the read gives no ref, as one the
 * pointer cannot reach, hides its value or its choice, which may be a password's or one under a
 * group whose odd character the read cleans away (the owner, 2026-12-15). A list with a choice of theirs
 * chosen is theirs, and so is a list with no name, which may be one a box of theirs shows apart
 * from itself; the page is still asked whether the guard finds it theirs by its own words.
 */
export function fromRead(
  field: Field,
  found: ReadonlyMap<string, string>,
): boolean | { readonly ask: string; readonly theirs?: true } {
  const { ref, seen } = field;
  const chosen = field.choices.some((choice) => isPersonsField(choice));
  if (ref === undefined) return true;
  if (found.get(ref) === keyOf(seen)) return true;
  if (chosen || (seen.role === "listbox" && seen.name === "")) return { ask: ref, theirs: true };
  return { ask: ref };
}
