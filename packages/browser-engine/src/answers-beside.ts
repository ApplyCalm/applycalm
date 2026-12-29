// The answer a list shows as plain text beside its field, as react-select and Ant Design draw it,
// which a read hides as it hides a field's value (values-page.ts). A change here is the owner's to
// read line by line (AGENTS.md, rule 28).
import { type ElementLine, elementLinesOf, type Seen } from "./elements.ts";
import { keyPartsOf, partsOf, textOf } from "./read-line.ts";
import { isPersonsField } from "./guard/odd.ts";
import { UNSPACED } from "./guard/private-words.ts";
import { LIST_ROLES } from "./read-roles.ts";
import { asksNothing } from "./said-before.ts";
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
  /** True for one that may also be the field's question, where the page draws it above the field. */
  readonly unsure?: true;
}

/** A field of a read, and what stands beside it. */
export interface Beside {
  readonly field: ElementLine;
  /** What may be its answer. A button may be a chip or only press something, which the page tells. */
  readonly answers: readonly Shown[];
  /** Every line of the same part of the page that shows words. */
  readonly around: readonly Shown[];
  /** The field's own list, when it stands open there. */
  readonly list?: Shown;
  /** True where the words before that part ask for something of the person's, and the field has no name. */
  readonly theirs?: true;
}

/** The nearest part around a field that shows words. */
interface Near {
  readonly around: readonly Shown[];
  readonly list?: Shown;
  /** The words of the next part out that stand before that one, for a field with no name. */
  readonly question: string;
}

/** The words the line of `element` shows, its text before its name. */
function wordsOf(lines: readonly string[], { index, seen }: ElementLine): string {
  const tail = partsOf(lines[index] ?? "")?.tail ?? "";
  const text = tail.startsWith(": ") ? textOf(tail.slice(2)) : "";
  return text === "" || seen.role === "button" ? seen.name : text;
}

/** Whether `words` are the question that the name of `field` starts with. */
function labels(words: string, { seen: { role, name } }: ElementLine): boolean {
  if (!WORDS.test(words) || NUMBER.test(words)) return false;
  const start = [name, name.replace(NO_WORD, "")].find((one) => one.startsWith(words));
  if (start === undefined || joins(words.at(-1) ?? "", start.charAt(words.length))) return false;
  // A label drawn over its list may name the field by its answer first, as "May Month of birth".
  const rest = start.slice(words.length);
  return !isAskedApart({ role, name: "", beside: rest }) || isPersonsField({ role, name: words });
}

/** Those of `around` that may be the answer of `field`, and not what it asks. */
function answersIn(field: ElementLine, { around, question }: Near): Shown[] {
  const { role, name, under, groups = [] } = field.seen;
  const isLabel = ({ words }: Shown) => labels(words, field);
  const said = around.filter(({ seen }) => !TOLD.has(seen.role));
  const labelled = said.some(isLabel);
  // With no label on show, the first words before the field may be its question.
  const first = said.find(({ index, seen }) => index < field.index && seen.role !== "button");
  // A name that only says how to answer, as "Select...", tells less than the words over the answer.
  const asks = question || (under ?? field.seen.beside ?? "");
  const beside = name === "" || (under !== undefined && asksNothing(name)) ? asks : name;
  const asked = { role, name: "", groups, beside };
  const alone = said.filter(({ seen }) => seen.role !== "button").length === 1;
  // Words that stand alone before a field nothing else asks for are its question.
  const isTheirs =
    under !== undefined || isAskedApart({ role, name: "", groups, beside: question });
  return said.flatMap((one): Shown[] => {
    if (isLabel(one)) return [];
    if (labelled || one !== first) return isAnswerIn(one.words, asked) ? [one] : [];
    if (name === "" && alone && !isTheirs) return [];
    // The question of a group's only field may stand above it, and its answer on its line.
    const sure = name !== "" || !alone || NUMBER.test(one.words);
    if (sure && isAnswerIn(one.words, { role, name: "" })) return [one];
    // "Savings account" may answer a field of its own name, and asks for one elsewhere.
    const answers = (name !== "" || isTheirs) && isAnswerIn(one.words, asked);
    if (!answers) return [];
    return [name !== "" && isAsked(one.words) ? one : { ...one, unsure: true }];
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
    if (holdsItsOwn(seen)) within = ends[index] ?? lines.length;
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

/** Whether what stands in a list, an option or a button is its own. A chip may have no name. */
const holdsItsOwn = ({ role, name }: Seen): boolean =>
  LIST_ROLES.has(role) || (role === "button" && name !== "");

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
      const near = nearestWords(read, field, open.toReversed());
      const answers = answersIn(field, near);
      const { role, name } = field.seen;
      const theirs = name === "" && isAskedApart({ role, name: "", beside: near.question });
      if (answers.length > 0)
        found.push({ field, answers, ...near, ...(theirs ? { theirs: true } : {}) });
    }
    open = [...open, { element: field, at }];
  }
  return found;
}

type Open = { readonly element: ElementLine; readonly at: number };

/** The lines under `element`, less those of `field`, and the list among them. */
function linesIn({ lines, ends, elements }: Read, { element, at }: Open, field: ElementLine) {
  const end = ends[element.index] ?? lines.length;
  const own = ends[field.index] ?? field.index;
  const shown: Shown[] = [];
  let [within, list]: [number, Shown | undefined] = [-1, undefined];
  for (let next = at + 1; (elements[next]?.index ?? end) < end; next += 1) {
    const one = elements[next];
    if (one === undefined || one.index < within) continue;
    if (one.index >= field.index && one.index < own) continue;
    const last = ends[one.index] ?? lines.length;
    if (holdsItsOwn(one.seen)) within = last;
    const words = LIST_ROLES.has(one.seen.role) ? "" : wordsOf(lines, one);
    if (words !== "") shown.push({ ...one, words, end: last });
    if (one.seen.role === "listbox") list = { ...one, words, end: last };
  }
  return { shown, list };
}

/** The words in the nearest of `outer`, the parts around `field`, that shows some. */
function nearestWords(read: Read, field: ElementLine, outer: readonly Open[]): Near {
  const { lines, ends, fields, lists } = read;
  const own = ends[field.index] ?? field.index;
  const key = partsOf(lines[field.index] ?? "")?.key;
  const isOpen = key !== undefined && keyPartsOf(key)?.attributes.includes(OPEN) === true;
  /** How many of the kind `before` counts stand under `element`, but for the field's own lines. */
  const others = (before: readonly number[], element: ElementLine): number => {
    const countTo = (line: number) => before[line] ?? 0;
    const all = countTo(ends[element.index] ?? lines.length) - countTo(element.index + 1);
    return all - (countTo(own) - countTo(field.index));
  };
  let near: Near = { around: [], question: "" };
  let from: number | undefined;
  for (const each of outer) {
    // The options of the field's own open list may stand beside it.
    const options = isOpen ? Math.min(1, others(lists, each.element)) : 0;
    if (others(fields, each.element) > options) return near;
    const { shown, list } = linesIn(read, each, field);
    // A button alone may open the list, so what stands further out counts too.
    const isWords = ({ seen }: Shown) => seen.role !== "button" && !TOLD.has(seen.role);
    if (from !== undefined) {
      const start = from;
      const before = shown.filter((one) => isWords(one) && one.index < start);
      if (before.length > 0)
        return { ...near, question: before.map(({ words }) => words).join(" ") };
      continue;
    }
    near = { around: shown, question: "", ...(list === undefined ? {} : { list }) };
    if (!shown.some(isWords)) continue;
    if (field.seen.name !== "") return near;
    from = each.element.index;
  }
  return near;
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
