// The answer a list shows as plain text beside its field, as react-select and Ant Design draw it,
// which a read hides as it hides a field's value (values-page.ts). A change here is the owner's to
// read line by line (AGENTS.md, rule 28).
import { type ElementLine, elementLinesOf, keyPartsOf, partsOf, textOf } from "./elements.ts";
import { UNSPACED } from "./guard/private-words.ts";
import { LIST_ROLES } from "./read-roles.ts";
import { DIGIT, isAnswerIn, isAsked, isAskedApart, WORDS } from "./unpicked.ts";
import { endsOf } from "./values.ts";

const roles = (words: string): ReadonlySet<string> => new Set(words.split(" "));
// The roles a list's own field has, and those of any other field, which ends the search for words.
const OWN = roles("combobox searchbox textbox");
const FIELDS = roles("checkbox combobox listbox radio searchbox slider spinbutton switch textbox");
// What a page tells a screen reader, which may repeat the answer and is none itself.
const TOLD = roles("alert log status");
// A list whose options stand open beside its field, as the read writes it.
const OPEN = "[expanded]";
// Words of digits alone are an answer, also where the field's name starts with them.
const NUMBER = /^[\p{N}\s./-]+$/u;
// A mark before a question, as the star of one that needs an answer.
const NO_WORD = /^[^\p{L}\p{N}]+/u;

/** A line beside a field, the words it shows, and the index past the last line under it. */
export interface Shown extends ElementLine {
  readonly words: string;
  readonly end: number;
}

/** A field of a read, and what stands beside it. */
export interface Beside {
  readonly field: ElementLine;
  /** What may be its answer. A button may be a chip or only press something, which the page tells. */
  readonly answers: readonly Shown[];
  /** Every line of the same part of the page that shows words. */
  readonly around: readonly Shown[];
}

/** The words the line of `element` shows, its text before its name. */
function wordsOf(lines: readonly string[], { index, seen }: ElementLine): string {
  const tail = partsOf(lines[index] ?? "")?.tail ?? "";
  const text = tail.startsWith(": ") ? textOf(tail.slice(2)) : "";
  return text === "" || seen.role === "button" ? seen.name : text;
}

/** Those of `around` that may be the answer of `field`, and not what it asks. */
function answersIn(field: ElementLine, around: readonly Shown[]): Shown[] {
  const { role, name, groups = [] } = field.seen;
  const asks = name.replace(NO_WORD, "");
  const isLabel = ({ words }: Shown) =>
    asks !== "" &&
    WORDS.test(words) &&
    !NUMBER.test(words) &&
    [name, asks].some((one) => one.startsWith(words));
  const said = around.filter(({ seen }) => !TOLD.has(seen.role));
  const labelled = said.some(isLabel);
  // With no label on show, the first words before the field may be its question.
  const first = said.find(({ index, seen }) => index < field.index && seen.role !== "button");
  const asked = { role, name: "", groups, beside: name === "" ? (field.seen.beside ?? "") : name };
  const alone = said.filter(({ seen }) => seen.role !== "button").length === 1;
  // Words that stand alone before a field nothing names are its question.
  const grouped = isAskedApart({ role, name: "", groups });
  return said.filter((one) => {
    if (isLabel(one)) return false;
    if (labelled || one !== first) return isAnswerIn(one.words, asked);
    if (name === "" && alone && !grouped) return false;
    // "Savings account" may answer a field of its own name, and asks for one elsewhere.
    const answers = name !== "" && isAsked(one.words);
    return isAnswerIn(one.words, answers ? asked : { role, name: "" });
  });
}

interface Read {
  readonly lines: readonly string[];
  readonly ends: readonly number[];
  readonly elements: readonly ElementLine[];
  /** How many fields, and how many standing lists, start before each line, but for those in one. */
  readonly fields: readonly number[];
  readonly lists: readonly number[];
}

function readOf(tree: string): Read {
  const lines = tree.split("\n");
  const ends = endsOf(lines);
  const elements = elementLinesOf(tree);
  const starts = new Map<number, string>();
  let within = -1;
  for (const { index, seen } of elements) {
    if (index < within) continue;
    if (FIELDS.has(seen.role)) starts.set(index, seen.role);
    if (holdsItsOwn(seen.role)) within = ends[index] ?? lines.length;
  }
  const countOf = (isOne: (role: string) => boolean): number[] => {
    const before = [0];
    for (const index of lines.keys())
      before.push((before.at(-1) ?? 0) + (isOne(starts.get(index) ?? "") ? 1 : 0));
    return before;
  };
  const fields = countOf((role) => role !== "");
  return { lines, ends, elements, fields, lists: countOf((role) => role === "listbox") };
}

/** Whether what stands in an element of `role`, a list, an option or a button, is its own. */
const holdsItsOwn = (role: string): boolean => LIST_ROLES.has(role) || role === "button";

/**
 * What stands beside each field of `tree` that may be a list's: the words of the smallest part of
 * the page around it that shows any, and holds no other field.
 */
export function answersBeside(tree: string): Beside[] {
  const read = readOf(tree);
  const found: Beside[] = [];
  let open: readonly { readonly element: ElementLine; readonly at: number }[] = [];
  for (const [at, field] of read.elements.entries()) {
    open = open.filter(({ element }) => element.depth < field.depth);
    const inList = open.some(({ element }) => LIST_ROLES.has(element.seen.role));
    if (OWN.has(field.seen.role) && !inList) {
      const around = nearestWords(read, field, open.toReversed());
      const answers = answersIn(field, around);
      if (answers.length > 0) found.push({ field, answers, around });
    }
    open = [...open, { element: field, at }];
  }
  return found;
}

/** The lines with words in the nearest of `outer`, the parts around `field`, that shows some. */
function nearestWords(
  { lines, ends, elements, fields, lists }: Read,
  field: ElementLine,
  outer: readonly { readonly element: ElementLine; readonly at: number }[],
): Shown[] {
  const own = ends[field.index] ?? field.index;
  const key = partsOf(lines[field.index] ?? "")?.key;
  const isOpen = key !== undefined && keyPartsOf(key)?.attributes.includes(OPEN) === true;
  /** How many of the kind `before` counts stand under `element`, but for the field's own lines. */
  const others = (before: readonly number[], element: ElementLine): number => {
    const countTo = (line: number) => before[line] ?? 0;
    const all = countTo(ends[element.index] ?? lines.length) - countTo(element.index + 1);
    return all - (countTo(own) - countTo(field.index));
  };
  let buttons: Shown[] = [];
  for (const { element, at } of outer) {
    const end = ends[element.index] ?? lines.length;
    // The options of the field's own open list may stand beside it.
    const options = isOpen ? Math.min(1, others(lists, element)) : 0;
    if (others(fields, element) > options) return buttons;
    const shown: Shown[] = [];
    let within = -1;
    for (let next = at + 1; (elements[next]?.index ?? end) < end; next += 1) {
      const one = elements[next];
      if (one === undefined || one.index < within) continue;
      if (one.index >= field.index && one.index < own) continue;
      const last = ends[one.index] ?? lines.length;
      if (holdsItsOwn(one.seen.role)) within = last;
      const words = LIST_ROLES.has(one.seen.role) ? "" : wordsOf(lines, one);
      if (words !== "") shown.push({ ...one, words, end: last });
    }
    // A button alone may open the list, so what stands further out counts too.
    if (shown.some(({ seen }) => seen.role !== "button" && !TOLD.has(seen.role))) return shown;
    buttons = shown;
  }
  return buttons;
}

/**
 * The lines of `tree` that tell a screen reader something, which may stand anywhere on the page:
 * each in a part whose role says so, and each that shows one of `live`, the texts of the parts the
 * page marks so. An option is none, as hiding one would tell the choice.
 */
export function toldIn(tree: string, live: ReadonlySet<string>): Shown[] {
  const lines = tree.split("\n");
  const ends = endsOf(lines);
  const found: Shown[] = [];
  let [toldEnd, listEnd] = [0, 0];
  for (const one of elementLinesOf(tree)) {
    const end = ends[one.index] ?? lines.length;
    if (LIST_ROLES.has(one.seen.role)) listEnd = Math.max(listEnd, end);
    if (TOLD.has(one.seen.role)) toldEnd = Math.max(toldEnd, end);
    if (one.index < listEnd) continue;
    const words = wordsOf(lines, one);
    if (one.index < toldEnd || live.has(words)) found.push({ ...one, words, end });
  }
  return found;
}

const LETTER = /[\p{L}\p{M}]/u;

/** Whether `one` and `next`, two signs side by side, stand in one word or one number. */
function joins(one: string, next: string): boolean {
  if (DIGIT.test(one) && DIGIT.test(next)) return true;
  return LETTER.test(one) && LETTER.test(next) && !UNSPACED.test(one) && !UNSPACED.test(next);
}

/** Whether `words` say `secret` in any case, and not only as a part of a longer word or number. */
function says(words: string, secret: string): boolean {
  const [text, sought] = [words.toLowerCase(), secret.toLowerCase()];
  for (let at = text.indexOf(sought); at !== -1; at = text.indexOf(sought, at + 1)) {
    const end = at + sought.length;
    const isPart =
      joins(text.charAt(at - 1), text.charAt(at)) || joins(text.charAt(end - 1), text.charAt(end));
    if (!isPart) return true;
  }
  return false;
}

/** Those of `around` that show one of `secrets`, as "option 1977, selected." does. */
export const repeating = (around: readonly Shown[], secrets: readonly string[]): Shown[] =>
  around.filter(({ words }) => secrets.some((secret) => says(words, secret)));
