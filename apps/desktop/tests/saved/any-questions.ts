// The questions of a form of any site, found in the tree the agent reads. Nothing here knows a site
// or an application system: a question is a field, or choices that stand together, and the words
// before it, and a page says which it requires by a mark, by a word or for all of them at once.
import { type ElementLine, elementLinesOf } from "@applycalm/browser-engine/elements";
import { asksNothing } from "@applycalm/browser-engine/said-before";
import { endOf, isChoice, isMarked, type Shown, shownOf, wordsOf } from "./any-holds.ts";
import {
  ALL_ABROAD,
  NEXT_ABROAD,
  OPTIONAL_ABROAD,
  REQUIRED_ABROAD,
  STAR_NOTE_ABROAD,
  SENDS_ABROAD,
  SOME_ABROAD,
} from "./any-words.ts";

export type Control = ElementLine & { readonly ref: string };

export interface AnyQuestion {
  readonly label: string;
  readonly required: boolean;
  /** A last box a button that is off may wait for, though the page marks it in no way. */
  readonly held: boolean;
  /** The field, or each choice of the question, in the page's order. */
  readonly controls: readonly [Control, ...Control[]];
  /** What a list of the question offers in the read, less the option it stands on. */
  readonly options: readonly string[];
  /** What the read shows of its answer. */
  readonly shown: Shown;
}

const FIELDS = new Set(["textbox", "searchbox", "spinbutton", "combobox", "listbox", "slider"]);
const SENDS = /\b(submit|apply|send|next|continue)\b|إرسال|[أا]رسل|ارسال|التالي|متابعة|تقديم/i;
// A line that means the fields with a star or a mark alone, or not all of them, says less.
const ALL =
  /(?<!\bnot )\ball (the )?(fields|questions)((?!\bnot\b(?! marked( as)? optional)|asterisk|\bstar|\bmarked\b(?!( as)? \(?optional))[^.*✱])*(mandatory|required)|(?<!ليست? )جميع الحقول (مطلوبة|إلزامية)/i;
// What a line requires of all the fields marks no single one.
const OF_ALL =
  /\ball (the )?(fields|questions)\b[^.]*\b(required|mandatory)\b|جميع الحقول[^.]*(مطلوب|إلزامي)/i;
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
  /^\s*[*✱].*(\bfields?\b|felder|campos|champs|campi|поля)|\bfields\b[^.]*[*✱][^.]*\p{L}|\bfields\b[^.]*\b(star|asterisk)\b/iu;
const REQUIRED = /^\s*[*✱]|[*✱]\s*$|\brequired\b|^\(?مطلوب\)?$|\((مطلوب|إلزامي)\)/i;

const sends = (name: string) =>
  SENDS.test(name) || SENDS_ABROAD.test(name) || NEXT_ABROAD.test(name);
const mayWait = (words: string) =>
  (OPTIONAL.test(words) || OPTIONAL_ABROAD.test(words)) &&
  ![ALL, OF_ALL, ALL_ABROAD].some((each) => each.test(words));
// In many languages the words for optional hold the one for required.
const requires = (words: string) =>
  !mayWait(words) &&
  !OF_ALL.test(words) &&
  !STAR_NOTE.test(words) &&
  !SOME_ABROAD.test(words) &&
  (REQUIRED.test(words) || (REQUIRED_ABROAD.test(words) && !STAR_NOTE_ABROAD.test(words)));

interface Read {
  readonly lines: readonly string[];
  readonly found: readonly ElementLine[];
}

/** The lines of a read from one up to another. */
interface Block {
  readonly from: number;
  readonly to: number;
}

// The parts a read gives a sentence whose one word is bold.
const PART_OF_LINE = /^\s*- '?(text|strong|emphasis)\b/;

/** What each line of `tree` says, with a sentence that stands in more than one of them as one. */
function sentencesOf(tree: string): readonly string[] {
  const lines = tree.split("\n");
  const said = [...lines];
  for (const { index } of blocksOf(lines)) {
    const parts = lines.slice(index + 1, endOf(lines, index));
    if (parts.length < 2 || !parts.every((line) => PART_OF_LINE.test(line))) continue;
    said.fill("", index + 1, index + 1 + parts.length);
    said[index] = parts.flatMap((line) => wordsOf(line, undefined)).join(" ");
  }
  return said;
}

/** Whether a page says that it requires every field: one that names a star requires those alone. */
const requiresAll = (tree: string) =>
  sentencesOf(tree).some(
    (line) => ALL.test(line) || (ALL_ABROAD.test(line) && !SOME_ABROAD.test(line)),
  );

/** `words` without the mark of a field that is required or may be left out. */
const unmarked = (words: string) =>
  squashed(
    words
      .replace(/\(?(required|optional|مطلوب|اختياري)\)?\s*$/i, "")
      .replace(/[-–([（][^-–()[\]（）]+[)\]）]?\s*$/, (mark) => (mayWait(mark) ? "" : mark)),
  );

/** How many of `each` stand between two lines of the read. */
const inside = (from: number, to: number, each: readonly ElementLine[]) =>
  each.filter(({ index }) => index >= from && index < to).length;

/**
 * The block of the page that holds the form: the smallest with more than half of the page's fields
 * and, when the page has a button that sends or goes on, with that one. A search box, a sign-up in
 * the footer and a cookie dialog stand outside it.
 */
function formIn({ lines, found }: Read): Block {
  const fields = found.filter(({ ref, seen }) => ref !== undefined && isField(seen));
  const senders = found.filter(({ seen }) => seen.role === "button" && sends(seen.name));
  let form: Block = { from: 0, to: lines.length };
  for (const { index: from } of blocksOf(lines)) {
    const to = endOf(lines, from);
    if (from < form.from || to > form.to) continue;
    const most = inside(from, to, fields) * 2 > fields.length;
    const ends = inside(form.from, form.to, senders) === 0 || inside(from, to, senders) > 0;
    if (most && ends) form = { from, to };
  }
  return form;
}

const blocksOf = (lines: readonly string[]) =>
  lines.flatMap((line, index) => (line.endsWith(":") ? [{ index }] : []));

const isField = ({ role, inList, name }: ElementLine["seen"]) =>
  inList !== true &&
  (FIELDS.has(role) || isChoice({ role }) || (role === "button" && LIST_BUTTON.test(name)));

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
  if (last === undefined || first === undefined || !isChoice(next.seen)) return false;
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

function gathered({ lines, found }: Read, form: Block): Gathered[] {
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
  const choices = isChoice(seen) ? controls : [];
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
  const seenAt = new Map(read.found.map((one) => [one.index, one]));
  // A box after the last field, left open while the button that sends is off, is what it waits for.
  const form = formIn(read);
  const waits = read.found.some(
    ({ index, seen }) =>
      index >= form.from &&
      index < form.to &&
      seen.role === "button" &&
      sends(seen.name) &&
      (lines[index] ?? "").includes("[disabled]"),
  );
  const all = gathered(read, form);
  const lastField = all.findLastIndex(({ controls }) => controls[0].seen.role !== "checkbox");
  const labels = new Set(all.map((each) => unmarked(labelOf(each))));
  const everyField = requiresAll(tree);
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
    // One field's own heading leaves the mark of the next field alone.
    const own = says || marks.some(requires);
    const named = unmarked(each.heading);
    const others = named !== "" && labels.has(named) && unmarked(label) !== named;
    const spare =
      marks.some(mayWait) || (mayWait(each.heading) && !((own || everyField) && others));
    const last = all[at - 1]?.controls.at(-1)?.index;
    const from = last === undefined ? 0 : endOf(lines, last);
    return { each, from, label, marked: own || under, held, spare };
  });
  // A page that marks what may be left out, or says that nothing may, marks nothing else.
  const allMarked =
    everyField || (questions.some(({ spare }) => spare) && !questions.some((q) => q.marked));
  return questions.map(({ each, from, label, marked, held, spare }) => {
    const [{ index }] = each.controls;
    const listed = read.found.filter((one) => one.index > index && one.index < endOf(lines, index));
    return {
      label,
      required: !spare && (allMarked || marked),
      held,
      controls: each.controls,
      options: listed.flatMap((one) =>
        one.seen.role === "option" && !isMarked(lines[one.index] ?? "", "[selected]")
          ? [one.seen.name]
          : [],
      ),
      shown: shownOf({ lines, seenAt }, { ...each, label }, { from, to: each.to }),
    };
  });
}
