// What a question of any site's form holds, as the read of its page shows it. The words that ask
// the question and the choices a list only offers are no answer, whatever they say.
import type { ElementLine } from "@applycalm/browser-engine/elements";
import { keyPartsOf, partsOf, textOf } from "@applycalm/browser-engine/read-line";
import type { AnyQuestion, Control } from "./any-questions.ts";
import { depthOf } from "./questions.ts";

const CHOICES = new Set(["radio", "checkbox", "switch"]);
export const isChoice = ({ role }: Pick<ElementLine["seen"], "role">) => CHOICES.has(role);

/** What a question shows of its answer. */
export interface Shown {
  /** The names of the choices that are ticked. */
  readonly ticked: readonly string[];
  /** The choices drawn as part-ticked, which says nothing of whether they are ticked. */
  readonly mixed: readonly Control[];
  /** The words inside the field: its text, or what its list stands on. */
  readonly inside: readonly string[];
  /** The words before the field and after it, where a page can draw each choice made in a list. */
  readonly before: readonly string[];
  readonly after: readonly string[];
}

interface Lines {
  readonly lines: readonly string[];
  readonly seenAt: ReadonlyMap<number, ElementLine>;
}

/** What a line shows itself: its name and its text, less those with no letter, number or mark. */
export function wordsOf(line: string, seen: ElementLine["seen"] | undefined): readonly string[] {
  const parts = partsOf(line);
  if (parts === undefined || parts.key.startsWith("/")) return [];
  const text = parts.tail.startsWith(": ") ? textOf(parts.tail.slice(2)) : "";
  return [...new Set([seen?.name ?? "", text])].filter((one) => /[\p{L}\p{N}*✱]/u.test(one));
}

/** Whether the page says `mark` of the element of `line`, not whether its words hold it. */
export const isMarked = (line: string, mark: string): boolean =>
  keyPartsOf(partsOf(line)?.key ?? "")?.attributes.includes(mark) === true;

/** The place after the last line under the line at `at`. */
export function endOf(lines: readonly string[], at: number): number {
  const depth = depthOf(lines[at] ?? "");
  const next = lines.findIndex((line, place) => place > at && depthOf(line) <= depth);
  return next === -1 ? lines.length : next;
}

interface Part {
  readonly from: number;
  readonly to: number;
}

/** The words of a part of the read, less each choice that is only offered and all it holds. */
function wordsIn({ lines, seenAt }: Lines, { from, to }: Part, buttons = true): readonly string[] {
  const words: string[] = [];
  let at = from;
  while (at < to) {
    const line = lines[at] ?? "";
    const seen = seenAt.get(at)?.seen;
    const offered = seen?.role === "option" && !isMarked(line, "[selected]");
    if (offered || (seen?.role === "button" && !buttons)) at = endOf(lines, at);
    else {
      words.push(...wordsOf(line, seen));
      at += 1;
    }
  }
  return words;
}

/** Whether a button that opens a list has no words before it that ask its question. */
export const asksItself = ({
  label,
  controls: [{ seen }],
}: Pick<AnyQuestion, "label" | "controls">) => seen.role === "button" && seen.name === label;

/** The words inside `control`, whose lines end before `end`. */
function insideOf(read: Lines, question: Pick<AnyQuestion, "controls" | "label">, end: number) {
  const { label, controls } = question;
  const [{ index, seen }] = controls;
  const own = wordsOf(read.lines[index] ?? "", undefined);
  // A button that opens a list has its choice in its name, behind the words that ask for it.
  const asks = asksItself(question) ? "" : label.replace(/(?:[\s*✱]|\(?required\)?)+$/iu, "");
  const named = seen.role === "button" ? [seen.name.replace(asks, "")] : [];
  const under = wordsIn(read, { from: index + 1, to: end }, false);
  return [...named, ...own, ...under.filter((one) => one !== label)];
}

/** What `question` shows, whose words stand between `from` and `to`. */
export function shownOf(
  read: Lines,
  question: Pick<AnyQuestion, "controls" | "label">,
  { from, to }: Part,
): Shown {
  const { controls } = question;
  const [{ index: field }] = controls;
  const end = endOf(read.lines, field);
  const drawnAs = (mark: string) =>
    controls.filter(({ index }) => isMarked(read.lines[index] ?? "", mark));
  return {
    ticked: drawnAs("[checked]").map(({ seen }) => seen.name.trim()),
    mixed: drawnAs("[checked=mixed]"),
    inside: insideOf(read, question, end),
    before: wordsIn(read, { from, to: field }),
    after: wordsIn(read, { from: end, to }),
  };
}

const digits = (words: string) => words.replaceAll(/\D/g, "");
const squashed = (words: string) => words.toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, "");

/** Whether `words` hold `asked`, with what a page adds to a date, a phone number or an amount. */
function wordsHold(words: string, asked: string, role: string): boolean {
  // A calendar writes the day it was asked for with marks of its own.
  if (/^\d{4}-\d\d-\d\d$/.test(asked) && digits(words) === digits(asked)) return true;
  if (/^0\d{8,}$/.test(asked)) return digits(words).endsWith(asked.slice(1));
  if (!/^\d+$/.test(asked)) return words.includes(asked);
  // A page can part the thousands of an amount, but a number field holds 4.000 as four.
  const plain = role === "spinbutton" ? words : words.replaceAll(/(?<=\d)[,.](?=\d{3}(?!\d))/g, "");
  // 14,000 is not 4000, and neither is 4000.50.
  return new RegExp(`(?<!\\d|\\d[.,])${asked}(?!\\d|[.,]0*[1-9])`).test(plain);
}

// A list can hold its choice in a line of the page's own, beside the field.
const LISTS = new Set(["combobox", "listbox", "button"]);
// What a page can put on the name of a choice once it is ticked.
const TICKS = /^[\s✓✔☑]+|[\s✓✔☑]+$/gu;

/** The question before its answer, and just after it. */
export interface Earlier {
  readonly was: AnyQuestion;
  readonly once: AnyQuestion;
}

/**
 * Whether the page draws `asked` beside `question`, where the answer brought it. The place between
 * two lists is around both, so only the side on which it came says whose choice it is.
 */
function drawsBeside(question: AnyQuestion, asked: string, { was, once }: Earlier): boolean {
  const times = (words: readonly string[]) =>
    words.filter((one) => squashed(one) === squashed(asked)).length;
  return (["before", "after"] as const).some((side) => {
    const first = times(was.shown[side]);
    return times(once.shown[side]) > first && times(question.shown[side]) > first;
  });
}

/** Whether `question` holds the answer `asked`. `shows` is the value of its field. */
export function holdsAny(
  question: AnyQuestion,
  asked: string,
  shows: string,
  earlier: Earlier = { was: question, once: question },
): boolean {
  const [{ seen }] = question.controls;
  const { ticked, inside } = question.shown;
  if (isChoice(seen))
    return ticked.some((one) => one === asked.trim() || one.replaceAll(TICKS, "") === asked.trim());
  if (asked === "") return false;
  // A list can hold a hint, which stood there before.
  const isNew = (words: string) =>
    squashed(words) === squashed(asked) || !earlier.was.shown.inside.includes(words);
  const has = (words: string) => isNew(words) && wordsHold(words, asked, seen.role);
  // Where the list itself stood on the answer, the same words beside it are only an echo of it.
  const besides = LISTS.has(seen.role) && !earlier.once.shown.inside.some(has);
  return (
    wordsHold(shows, asked, seen.role) ||
    inside.some(has) ||
    (besides && drawsBeside(question, asked, earlier))
  );
}
