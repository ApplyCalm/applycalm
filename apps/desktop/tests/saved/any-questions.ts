// The questions of a form of any site, found in the tree the agent reads. Nothing here knows a site
// or an application system: a question is a field, or choices that stand together, and the words
// before it, and a page says which it requires by a mark, by a word or for all of them at once.
import { type ElementLine, elementLinesOf } from "@applycalm/browser-engine/elements";
import { asksNothing } from "@applycalm/browser-engine/said-before";
import { partsOf, textOf } from "@applycalm/browser-engine/read-line";
import {
  ALL_ABROAD,
  NEXT_ABROAD,
  OPTIONAL_ABROAD,
  REQUIRED_ABROAD,
  STAR_NOTE_ABROAD,
  SENDS_ABROAD,
  SOME_ABROAD,
} from "./any-words.ts";
import { depthOf } from "./questions.ts";

type Control = ElementLine & { readonly ref: string };

export interface AnyQuestion {
  readonly label: string;
  readonly required: boolean;
  /** A last box a button that is off may wait for, though the page marks it in no way. */
  readonly held: boolean;
  /** The field, or each choice of the question, in the page's order. */
  readonly controls: readonly [Control, ...Control[]];
  /** What a list of the question offers in the read, less the option it stands on. */
  readonly options: readonly string[];
  /** The words the read shows from the end of the question before to the end of this one. */
  readonly shows: string;
}

const FIELDS = new Set(["textbox", "searchbox", "spinbutton", "combobox", "listbox", "slider"]);
const CHOICES = new Set(["radio", "checkbox", "switch"]);
const SENDS = /\b(submit|apply|send|next|continue)\b|إرسال|[أا]رسل|ارسال|التالي|متابعة|تقديم/i;
const ALL = /all (the )?(fields|questions)[^.]*(mandatory|required)|جميع الحقول (مطلوبة|إلزامية)/i;
const OPTIONAL = /\boptional\b|اختياري/i;
// A button that opens a list says no more in a read than that it is required or waits for a choice.
const LIST_BUTTON = /\brequired$|\b(select|choose) (one|an option)$/i;
// A part of a date says which part it is, and its group says which date.
const PART = /^(day|month|year)$/i;
// One that agrees to something is no choice among others.
const AGREES = /\b(agree|consent)\b|[أا]وافق|موافق|동의/i;
// One that says no answers the same question as the one beside it that agrees.
const DECLINES =
  /\b(not|don['’]?t)\s+(\w+\s+)?(agree|consent)\b|(^|\s)(لا|غير)\s+([أا]وافق|موافق)|동의하지/i;
// A note that says what a star stands for marks no field.
const STAR_NOTE =
  /^\s*[*✱].*(\bfields?\b|felder|campos|champs|campi|поля)|\bfields\b[^.]*[*✱][^.]*\p{L}/iu;
const REQUIRED = /^\s*[*✱]|[*✱]\s*$|\brequired\b|^\(?مطلوب\)?$|\((مطلوب|إلزامي)\)/i;

const sends = (name: string) =>
  SENDS.test(name) || SENDS_ABROAD.test(name) || NEXT_ABROAD.test(name);
const mayWait = (words: string) => OPTIONAL.test(words) || OPTIONAL_ABROAD.test(words);
// In many languages the words for optional hold the one for required.
const requires = (words: string) =>
  !mayWait(words) &&
  !STAR_NOTE.test(words) &&
  !SOME_ABROAD.test(words) &&
  (REQUIRED.test(words) || (REQUIRED_ABROAD.test(words) && !STAR_NOTE_ABROAD.test(words)));

interface Read {
  readonly lines: readonly string[];
  readonly found: readonly ElementLine[];
}

/** Whether a page says that it requires every field: one that names a star requires those alone. */
const requiresAll = (tree: string) =>
  ALL.test(tree) ||
  tree.split("\n").some((line) => ALL_ABROAD.test(line) && !SOME_ABROAD.test(line));

/** `words` without the mark of a required field. */
const unmarked = (words: string) => squashed(words.replace(/\(?(required|مطلوب)\)?\s*$/i, ""));

/** The place after the last line under the line at `at`. */
function endOf(lines: readonly string[], at: number): number {
  const depth = depthOf(lines[at] ?? "");
  const next = lines.findIndex((line, place) => place > at && depthOf(line) <= depth);
  return next === -1 ? lines.length : next;
}

/** How many of `each` stand between two lines of the read. */
const inside = (from: number, to: number, each: readonly ElementLine[]) =>
  each.filter(({ index }) => index >= from && index < to).length;

/**
 * The block of the page that holds the form: the smallest with more than half of the page's fields
 * and, when the page has a button that sends or goes on, with that one. A search box, a sign-up in
 * the footer and a cookie dialog stand outside it.
 */
function formIn({ lines, found }: Read): { readonly from: number; readonly to: number } {
  const fields = found.filter(({ ref, seen }) => ref !== undefined && isField(seen));
  const senders = found.filter(({ seen }) => seen.role === "button" && sends(seen.name));
  let form = { from: 0, to: lines.length };
  for (const { index: from } of blocksOf(lines)) {
    const to = endOf(lines, from);
    if (from < form.from || to > form.to) continue;
    const most = inside(from, to, fields) * 2 > inside(form.from, form.to, fields);
    const ends = inside(form.from, form.to, senders) === 0 || inside(from, to, senders) > 0;
    if (most && ends) form = { from, to };
  }
  return form;
}

const blocksOf = (lines: readonly string[]) =>
  lines.flatMap((line, index) => (line.endsWith(":") ? [{ index }] : []));

const isField = ({ role, inList, name }: ElementLine["seen"]) =>
  inList !== true &&
  (FIELDS.has(role) || CHOICES.has(role) || (role === "button" && LIST_BUTTON.test(name)));

/** What a line shows itself: its name and its text, less those with no letter, number or mark. */
function wordsOf(line: string, seen: ElementLine["seen"] | undefined): readonly string[] {
  const parts = partsOf(line);
  if (parts === undefined || parts.key.startsWith("/")) return [];
  const text = parts.tail.startsWith(": ") ? textOf(parts.tail.slice(2)) : "";
  return [...new Set([seen?.name ?? "", text])].filter((one) => /[\p{L}\p{N}*✱]/u.test(one));
}

const squashed = (words: string) => words.toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, "");

/** Whether `words` only name one of `choices`, as the text beside a radio does, or its letter. */
const namesChoice = (words: string, choices: readonly Control[]) =>
  squashed(words).length < 2 || choices.some(({ seen }) => squashed(seen.name) === squashed(words));

/** A question as it is gathered: its controls, and the words before the first of them. */
interface Gathered {
  readonly controls: [Control, ...Control[]];
  readonly before: readonly string[];
  /** The last heading before them, which can say that its whole part may be left out. */
  readonly heading: string;
  /** The headings over them that carry a mark. */
  readonly under: readonly string[];
  readonly to: number;
}

/** Whether `next` is one more choice of the question before it, which no new words part them. */
function goesWith(last: Gathered | undefined, next: Control, words: readonly string[]): boolean {
  const [first] = last?.controls ?? [];
  if (last === undefined || first === undefined || !CHOICES.has(next.seen.role)) return false;
  const together =
    first.seen.role === next.seen.role && first.seen.groups?.at(-1) === next.seen.groups?.at(-1);
  const name = last.controls.at(-1)?.seen.name ?? "";
  const agree = [name, next.seen.name].every((one) => AGREES.test(one) && !DECLINES.test(one));
  if (next.seen.role === "checkbox" && agree) return false;
  const before = squashed(name);
  return (
    together && words.every((one) => namesChoice(one, [next]) || before.includes(squashed(one)))
  );
}

/** Puts the heading of `line` in `over`, in place of the ones at its level and deeper. */
function headUnder(over: Map<number, string>, heading: string, line: string): void {
  const level = Number(/\[level=(\d)\]/.exec(line)?.[1] ?? 0);
  for (const deeper of over.keys()) if (deeper >= level) over.delete(deeper);
  over.set(level, heading);
}

function gathered({ lines, found }: Read): Gathered[] {
  const form = formIn({ lines, found });
  const seenAt = new Map(found.map((one) => [one.index, one]));
  const all: Gathered[] = [];
  let [words, heading]: [string[], string] = [[], ""];
  const over = new Map<number, string>();
  for (let at = form.from; at < form.to; at += 1) {
    const one = seenAt.get(at);
    const said = wordsOf(lines[at] ?? "", one?.seen);
    if (one?.seen.role === "heading") {
      heading = one.seen.name;
      headUnder(over, heading, lines[at] ?? "");
    }
    if (one?.ref === undefined || !isField(one.seen)) {
      if (one?.seen.role !== "option") words.push(...said);
      continue;
    }
    const control = { ...one, ref: one.ref };
    const last = all.at(-1);
    if (last !== undefined && goesWith(last, control, words)) last.controls.push(control);
    else {
      const under = [...over.values()].filter(requires);
      all.push({ controls: [control], before: words, heading, under, to: form.to });
    }
    words = [];
  }
  return all.map((each, at) => ({ ...each, to: all[at + 1]?.controls[0].index ?? form.to }));
}

// A count of the letters typed, or a sample of a number or a date, names nothing.
const NAMELESS = /^\P{L}*$/u;
const saysWhat = (words: string) => !asksNothing(words) && !NAMELESS.test(words);

/** The words that ask `gathered`: its field's own, or the ones before it. */
function labelOf({ controls, before, heading }: Gathered): string {
  const [{ seen }] = controls;
  const choices = CHOICES.has(seen.role) ? controls : [];
  const said = before.filter((one) => /\p{L}/u.test(one) && !namesChoice(one, choices));
  // A button that opens a list holds its answer in its name, so the words before it stay.
  if (seen.role === "button") return said.at(-1) ?? seen.name;
  if (choices.length < 2 && saysWhat(seen.name)) return seen.name;
  const asked = said.filter(saysWhat);
  const group = seen.groups?.at(-1);
  if (seen.role === "spinbutton" && group !== undefined && PART.test(seen.name))
    return `${group} ${seen.name}`;
  if (choices.length < 2) return said.at(-1) ?? seen.beside ?? seen.name;
  return (asked.includes(heading) ? heading : asked.at(-1)) ?? seen.groups?.at(-1) ?? seen.name;
}

/** The words that can hold the mark of a question: its label, and what follows it up to its field. */
function markedBy(
  { before }: Gathered,
  label: string,
  after: readonly string[],
): readonly string[] {
  const from = before.findIndex((one) => squashed(one).includes(squashed(label)));
  // A page can write the question under its field, so the words before it are another's.
  const under = after.find((one) => squashed(one) === squashed(label));
  if (from === -1 && under !== undefined) return [label, under];
  return [label, ...(from === -1 ? before.slice(-2) : before.slice(from))];
}

/** Each question of the form `tree` shows, in the page's order. */
export function anyQuestionsIn(tree: string): AnyQuestion[] {
  const lines = tree.split("\n");
  const read = { lines, found: elementLinesOf(tree) };
  // A box after the last field, left open while the button that sends is off, is what it waits for.
  const waits = read.found.some(
    ({ index, seen }) =>
      seen.role === "button" && sends(seen.name) && (lines[index] ?? "").includes("[disabled]"),
  );
  const all = gathered(read);
  const lastField = all.findLastIndex(({ controls }) => controls[0].seen.role !== "checkbox");
  const labels = new Set(all.map((each) => unmarked(labelOf(each))));
  const questions = all.map((each, at) => {
    const label = labelOf(each);
    const past = endOf(lines, each.controls[0].index);
    const after = lines.slice(past, each.to).flatMap((line) => wordsOf(line, undefined));
    const marks = markedBy(each, label, after);
    // A heading that names one field marks that field alone.
    const under = each.under.some((one) => !labels.has(unmarked(one)));
    const says = each.controls.some(
      ({ index, seen }) =>
        (lines[index] ?? "").includes("[required]") || requires(seen.groups?.at(-1) ?? ""),
    );
    const [{ seen }, ...more] = each.controls;
    const held = waits && at > lastField && seen.role === "checkbox" && more.length === 0;
    const spare = [...marks, each.heading].some(mayWait);
    return { each, label, marked: says || under || marks.some(requires), held, spare };
  });
  // A page that marks what may be left out, or says that nothing may, marks nothing else.
  const allMarked =
    requiresAll(tree) || (questions.some(({ spare }) => spare) && !questions.some((q) => q.marked));
  return questions.map(({ each, label, marked, held, spare }) => {
    const [{ index }] = each.controls;
    const listed = read.found.filter((one) => one.index > index && one.index < endOf(lines, index));
    return {
      label,
      required: !spare && (allMarked || marked),
      held,
      controls: each.controls,
      options: listed.flatMap((one) =>
        one.seen.role === "option" && !(lines[one.index] ?? "").includes("[selected]")
          ? [one.seen.name]
          : [],
      ),
      shows: [...each.before, ...lines.slice(index, each.to)].join("\n"),
    };
  });
}
