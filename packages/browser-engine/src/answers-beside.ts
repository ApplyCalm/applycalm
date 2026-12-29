// The answer a list shows as plain text beside its field, as react-select and Ant Design draw it,
// which a read hides as it hides a field's value (values-page.ts). A change here is the owner's to
// read line by line (AGENTS.md, rule 28).
import { type ElementLine, elementLinesOf, partsOf, textOf } from "./elements.ts";
import { LIST_ROLES } from "./read-roles.ts";
import { isAnswerIn } from "./unpicked.ts";
import { cutName, endsOf } from "./values.ts";

const roles = (words: string): ReadonlySet<string> => new Set(words.split(" "));
// The roles a list's own field has, and those of any other field, which ends the search for words.
const OWN = roles("combobox searchbox textbox");
const FIELDS = roles("checkbox combobox listbox radio searchbox slider spinbutton switch textbox");
// What a page tells a screen reader, which may repeat the answer and is none itself.
const TOLD = roles("alert log status");

/** A line beside a field, and the words it shows. */
export interface Shown extends ElementLine {
  readonly words: string;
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
  const isLabel = ({ words }: Shown) => name !== "" && name.startsWith(words);
  const said = around.filter(({ seen }) => !TOLD.has(seen.role));
  const labelled = said.some(isLabel);
  // With no label on show, the first words before the field may be its question.
  const first = said.find(({ index, seen }) => index < field.index && seen.role !== "button");
  const asked = { role, name: "", groups, beside: name === "" ? (field.seen.beside ?? "") : name };
  const alone = said.filter(({ seen }) => seen.role !== "button").length === 1;
  return said.filter((one) => {
    if (isLabel(one)) return false;
    if (labelled || one !== first) return isAnswerIn(one.words, asked);
    return (name !== "" || !alone) && isAnswerIn(one.words, { role, name: "" });
  });
}

/**
 * What stands beside each field of `tree` that may be a list's: the words of the smallest part of
 * the page around it that shows any, and holds no other field.
 */
export function answersBeside(tree: string): Beside[] {
  const lines = tree.split("\n");
  const ends = endsOf(lines);
  const elements = elementLinesOf(tree);
  const found: Beside[] = [];
  let open: readonly { readonly element: ElementLine; readonly at: number }[] = [];
  for (const [at, field] of elements.entries()) {
    open = open.filter(({ element }) => element.depth < field.depth);
    const inList = open.some(({ element }) => LIST_ROLES.has(element.seen.role));
    if (OWN.has(field.seen.role) && !inList) {
      const around = nearestWords({ lines, ends, elements }, field, open.toReversed());
      const answers = answersIn(field, around);
      if (answers.length > 0) found.push({ field, answers, around });
    }
    open = [...open, { element: field, at }];
  }
  return found;
}

interface Read {
  readonly lines: readonly string[];
  readonly ends: readonly number[];
  readonly elements: readonly ElementLine[];
}

/** The lines with words in the nearest of `outer`, the parts around `field`, that shows some. */
function nearestWords(
  { lines, ends, elements }: Read,
  field: ElementLine,
  outer: readonly { readonly element: ElementLine; readonly at: number }[],
): Shown[] {
  const own = ends[field.index] ?? field.index;
  for (const { element, at } of outer) {
    const end = ends[element.index] ?? lines.length;
    const shown: Shown[] = [];
    let within = -1;
    for (let next = at + 1; (elements[next]?.index ?? end) < end; next += 1) {
      const one = elements[next];
      if (one === undefined || one.index < within) continue;
      if (one.index >= field.index && one.index < own) continue;
      if (FIELDS.has(one.seen.role)) return [];
      // What a list, an option or a button holds is its own.
      if (LIST_ROLES.has(one.seen.role) || one.seen.role === "button")
        within = ends[one.index] ?? 0;
      const words = LIST_ROLES.has(one.seen.role) ? "" : wordsOf(lines, one);
      if (words !== "") shown.push({ ...one, words });
    }
    // A button alone, as one that opens the list, says nothing of what the list shows.
    if (shown.some(({ seen }) => seen.role !== "button" && !TOLD.has(seen.role))) return shown;
  }
  return [];
}

/** The lines of `tree` that tell a screen reader something, which may stand anywhere on the page. */
export function toldIn(tree: string): Shown[] {
  const lines = tree.split("\n");
  return elementLinesOf(tree)
    .filter(({ seen }) => TOLD.has(seen.role))
    .map((one) => ({ ...one, words: wordsOf(lines, one) }));
}

/** Those of `around` that show one of `answers`, as "option 1977, selected." does. */
export const repeating = (around: readonly Shown[], answers: readonly Shown[]): Shown[] => {
  const secrets = answers.map(({ words }) => words);
  return around.filter((one) => answers.includes(one) || cutName(one.words, secrets) !== undefined);
};
