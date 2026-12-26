// What a button that opens a list shows, which is the answer picked in it, hidden from a read as a
// field's value is where only the person gives it (README; ARCHITECTURE §4.4). A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle, Frame, Page } from "playwright-core";
import { asksToChoose } from "./answer-words.ts";
import { elementLinesOf, type Seen, tellsHow, withLists } from "./elements.ts";
import { type Element as Control, onlyTheirs } from "./guard/act.ts";
import { asksForOne, isIdAlone, isPartOfId } from "./guard/id-parts.ts";
import { UNSPACED } from "./guard/private-words.ts";
import { namesStep } from "./guard/steps.ts";
import { controlOfRef } from "./labelled-control.ts";
import type { Labelled } from "./labelled.ts";
import { ofPage } from "./labelled-found.ts";
import { BATCH, withElement } from "./links.ts";
import {
  askedBy,
  asName,
  labelIn,
  type Marks,
  marksOf,
  marksOnPage,
  readEachMarks,
} from "./opens-list.ts";
import { cutName, endsOf, type Field, keyOf } from "./values.ts";
import { kitOnPage } from "./written.ts";

// Each element a read may show as a button.
const BUTTONS = 'button, input, summary, [role~="button" i]';

/** What a frame says of its buttons, in one call, or nothing when its page broke the question. */
async function buttonsOf(frame: Frame): Promise<readonly Marks[] | undefined> {
  const held: { dispose(): Promise<void> }[] = [];
  const ask = async () => {
    const kit = await frame.evaluateHandle(kitOnPage);
    held.push(kit);
    const marks = await kit.evaluateHandle(marksOnPage);
    held.push(marks);
    const each = await frame
      .locator(BUTTONS)
      .evaluateAll((nodes, tell) => nodes.map((node) => tell(node)), marks);
    return readEachMarks(each);
  };
  try {
    return await ofPage(frame, ask(), undefined);
  } finally {
    await Promise.all(held.map((handle) => handle.dispose()));
  }
}

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** The words `marks` tell of a button, which its name in the read holds some of. */
const saidBy = ({ shown, labels }: Marks) => wordsOf([shown, ...labels].join(" "));

/**
 * Tells whether a button of the read by its name may be one that opens a list: one that shares a
 * word with such a button of the page, or whose words no other button of the page has. Nothing may
 * be one where no button of the page opens a list.
 */
function mayOpenIn(frames: readonly (readonly Marks[] | undefined)[]): (name: string) => boolean {
  if (frames.includes(undefined)) return () => true;
  const each = frames.flatMap((marks) => marks ?? []);
  const opening = each.filter(({ opens, unread }) => opens || unread);
  if (opening.length === 0) return () => false;
  const theirs = opening.map(saidBy);
  const shared = new Set(theirs.flat());
  const isMute = theirs.some((words) => words.length === 0);
  const others = new Set(
    each.filter((marks) => !opening.includes(marks)).map((marks) => saidBy(marks).join(" ")),
  );
  return (name) => {
    const words = wordsOf(name);
    return isMute || words.some((word) => shared.has(word)) || !others.has(words.join(" "));
  };
}

/** A button of the read that opens a list, or did or may, with no marks when the page didn't tell. */
type Opening = readonly [ref: string, marks: Marks | undefined];

/**
 * Those of the buttons `refs` name that open a list, or that `known` tells hid an answer before, or
 * nothing when one of them is gone.
 */
async function openingOf(
  tab: Page,
  refs: readonly string[],
  known: ReadonlySet<string>,
): Promise<Opening[] | undefined> {
  const found: Opening[] = [];
  for (let start = 0; start < refs.length; start += BATCH) {
    const batch = refs.slice(start, start + BATCH);
    const asked = batch.map(async (ref): Promise<Opening[] | undefined> => {
      const lookup = await withElement(tab, ref, async (element) => {
        const frame = await element.ownerFrame();
        return frame === null ? undefined : ofPage(frame, marksOf(element), undefined);
      });
      if (lookup.gone) return undefined;
      const marks = lookup.value;
      if (marks === undefined || marks.unread) return [[ref, undefined]];
      return marks.opens || known.has(ref) ? [[ref, marks]] : [];
    });
    for (const each of await Promise.all(asked)) {
      if (each === undefined) return undefined;
      found.push(...each);
    }
  }
  return found;
}

/** Whether `words` ask for one answer of the person's, as "Month of birth" does, and hold no more. */
function onlyAsks(words: string): boolean {
  const each = words.split(" ");
  const less = [each.slice(1), each.slice(0, -1)].map((some) => some.join(" "));
  return asksForOne(words) && !less.some((some) => some !== "" && asksForOne(some));
}

const WORDS = /[\p{L}\p{N}]/u;
// A digit in a question is an answer, as in "Number 5".
const DIGIT = /\p{N}/u;
// One word as short as this, or a last one of a few capitals, may be a series or a code a list
// offers, as "AN" is, though it names a part of an ID in some language.
const CODE = /^[\p{Lu}\p{Ll}]{1,2}$|(?:^| )\p{Lu}{1,4}$/u;
const namesPart = (words: string): boolean => isPartOfId(words) && !CODE.test(words);
const isAsked = (words: string): boolean =>
  !DIGIT.test(words) && (namesPart(words) || onlyAsks(words));
/** Whether `words` on a button are no answer: how to choose one, or only what is asked. */
const isUnpicked = (words: string): boolean => tellsHow(words) || isAsked(words);

/** Whether `words` start with what is asked, or with "ID", and go on, as "Date of birth May" does. */
function asksAndGoesOn(words: string): boolean {
  const each = words.split(" ");
  const starts = each.slice(1).map((_, at) => each.slice(0, at + 1).join(" "));
  return starts.some((start) => isAsked(start) || isIdAlone(start));
}

/** Whether `label`, all of a button's name, only asks, so it holds no answer in other words. */
function isQuestion(label: string): boolean {
  if (isUnpicked(label)) return true;
  const asked = label.replace(/\s*[?？؟]\s*$/u, "");
  if (asked === label || DIGIT.test(label)) return false;
  return isUnpicked(asked) || !asksAndGoesOn(asked);
}

/**
 * What of `name`, the name of a button that opens a list, the read hides: the answer it shows, all
 * of it where no label tells the two apart, or nothing where none is picked.
 */
export function answerIn(name: string, marks: Marks | undefined): readonly string[] {
  const value = asName(marks?.shown ?? "");
  if (marks === undefined || !WORDS.test(value)) return isUnpicked(name) ? [] : [name];
  const label = labelIn(name, marks);
  if (isUnpicked(value)) {
    // The page may name the button by an answer beside the words it shows.
    const more = name
      .slice(label?.length ?? 0)
      .replace(value, "")
      .trim();
    return !WORDS.test(more) || isUnpicked(more) ? [] : [name];
  }
  // A label may hold the answer in other words than the button shows it in.
  if (label === name) return isQuestion(name) ? [value] : [name, value];
  if (label !== undefined && DIGIT.test(label)) return [name];
  const rest = name.slice(label?.length ?? 0).replace(/^[^\p{L}\p{M}\p{N}]+/u, "");
  const hides = label === undefined ? [value] : [rest, value];
  const kept = cutName(name, hides)?.replace(/\[hidden\]$/, "");
  // Words before the answer that no label holds may be of the answer too.
  const isTold = kept !== undefined && (label !== undefined || isUnpicked(kept.trim()));
  return isTold ? hides : [name];
}

/** Whether `words` hold a word of `was`, in a script without spaces anywhere in them. */
function sharesWord(words: string, was: readonly string[]): boolean {
  const now = new Set(wordsOf(words));
  const all = words.toLowerCase();
  return was
    .flatMap(wordsOf)
    .some((word) => now.has(word) || (UNSPACED.test(word) && all.includes(word)));
}

/** Whether `words` hold every word of one of `was`. */
function holdsOne(words: string, was: readonly string[]): boolean {
  const now = new Set(wordsOf(words));
  return was.map(wordsOf).some((one) => one.length > 0 && one.every((word) => now.has(word)));
}

/** What a button was named and what it showed, in the reads that showed an answer on it. */
interface Was {
  readonly names: readonly string[];
  readonly answers: readonly string[];
}

/**
 * What a button that showed an answer is now: one that may show it still, one that asks for
 * something else or takes the form on, or one that shows no answer and tells of nothing new, as
 * "Loading" does before the answer comes back.
 */
export type Now = "answers" | "asksAnew" | "pauses";

/** What the button of `marks`, named `name`, is now, where it showed an answer as `was` tells. */
export function nowOf(name: string, marks: Marks | undefined, was: Was): Now {
  // Its page tells nothing of what it shows, so it may show the same.
  if (marks === undefined || marks.unread) return "answers";
  const { opens, shown } = marks;
  const words = `${name} ${shown}`;
  const says = WORDS.test(shown) ? shown : name;
  // "Next" is a word of "Next Office" too.
  if (!opens && namesStep(says) && !holdsOne(words, was.answers)) return "asksAnew";
  const isNew = !sharesWord(words, [...was.names, ...was.answers]);
  if (isNew && asksToChoose(says)) return "asksAnew";
  if (isNew && !opens) return "pauses";
  return answerIn(name, marks).length > 0 ? "answers" : "asksAnew";
}

/** `nowOf` the button `element`. */
export async function nowOn(element: ElementHandle, name: string, was: Was): Promise<Now> {
  const frame = await element.ownerFrame();
  const marks = frame === null ? undefined : await ofPage(frame, marksOf(element), undefined);
  return nowOf(name, marks, was);
}

/** The words `name` starts with that name a part of an ID, as "Issued by" does before an issuer. */
export function partAtStart(name: string): string | false {
  const words = name.split(" ");
  const starts = words.map((_, at) => words.slice(0, words.length - at).join(" "));
  return starts.find((start) => isPartOfId(start)) ?? false;
}

/**
 * Whether only the person picks in the list a button opens, by what the read shows of it, `seen`,
 * and by what the search for its question found, `asked`. A page that breaks what it is asked
 * leaves the button to those words alone, so its other buttons stay readable. Nothing when it is
 * gone.
 */
async function isTheirs(
  tab: Page,
  [ref, marks]: Opening,
  { seen, asked }: { readonly seen: Seen; readonly asked: Seen },
): Promise<boolean | undefined> {
  const says = (control: Control) =>
    [seen.name, asked.name].some((name) =>
      onlyTheirs({ ...control, ...asked, name, role: "combobox", tag: "button" }),
    );
  const byRead = says({ ...seen, tag: "button", inForm: true });
  if (byRead || marks === undefined) return byRead;
  const lookup = await withElement(tab, ref, async (element) =>
    says(await controlOfRef(tab, ref, element, seen)),
  );
  return lookup.gone ? undefined : lookup.value;
}

/** What the read hides of a button that shows an answer of the person's, or nothing where none is. */
export function hiddenOn(name: string, marks: Marks | undefined): readonly string[] {
  const hides = answerIn(name, marks);
  const value = asName(marks?.shown ?? "");
  // The page may name it by the question alone, so its name holds nothing of the answer.
  const isShown = hides.length > 0 && WORDS.test(value) && !isUnpicked(value);
  return isShown && !hides.includes(value) ? [...hides, value] : hides;
}

/**
 * What the read hides of each button of `opening` that is the person's, as each of `known` is, or
 * nothing when one went.
 */
async function hidesOf(
  tab: Page,
  { seen, known }: { seen: ReadonlyMap<string, Seen>; known: ReadonlySet<string> },
  opening: readonly Opening[],
): Promise<ReadonlyMap<string, readonly string[]> | undefined> {
  if (opening.length === 0) return new Map();
  const nameOf = (ref: string) => seen.get(ref)?.name ?? "";
  const asked = withLists(
    seen,
    new Map(
      opening.map(([ref, marks]) => [
        ref,
        marks === undefined ? partAtStart(nameOf(ref)) : askedBy(nameOf(ref), marks),
      ]),
    ),
  );
  const theirs = new Map<string, readonly string[]>();
  for (const button of opening) {
    const [ref, marks] = button;
    const [own, by] = [seen.get(ref), asked.get(ref)];
    // One that hid an answer hides all of its name once its page tells nothing of it.
    const isUntold = marks === undefined && known.has(ref);
    const hides = isUntold ? [nameOf(ref)] : hiddenOn(nameOf(ref), marks);
    if (own === undefined || by === undefined || hides.length === 0) continue;
    const persons = known.has(ref) || (await isTheirs(tab, button, { seen: own, asked: by }));
    if (persons === undefined) return undefined;
    if (persons) theirs.set(ref, hides);
  }
  return theirs;
}

/**
 * Each button of `tree` that shows an answer only the person gives, and what the read hides of it,
 * or nothing when one of its buttons went while it was read. One with no ref, as a button that takes
 * no press has none, can't be asked, so it is hidden as a field with none is. One in `known`, which
 * an earlier read hid by the same role and name, stays hidden whatever its page now says around it.
 */
export async function captionsOf(
  tab: Page,
  { tree, seen }: Labelled,
  known: ReadonlyMap<string, string>,
): Promise<Field[] | undefined> {
  const lines = elementLinesOf(tree).filter((line) => line.seen.role === "button");
  if (lines.length === 0) return [];
  const mayOpen = mayOpenIn(await Promise.all(tab.frames().map(buttonsOf)));
  const kept = new Set(
    lines.flatMap(({ ref, seen: shown }) =>
      ref !== undefined && known.get(ref) === keyOf(shown) ? [ref] : [],
    ),
  );
  const buttons = lines.filter(({ ref = "", seen: own }) => kept.has(ref) || mayOpen(own.name));
  const refs = buttons.flatMap(({ ref }) => (ref === undefined ? [] : [ref]));
  const opening = await openingOf(tab, refs, kept);
  const theirs = opening && (await hidesOf(tab, { seen, known: kept }, opening));
  if (theirs === undefined) return undefined;
  const ends = endsOf(tree.split("\n"));
  return buttons.flatMap((element): Field[] => {
    const { index, ref, seen: shown } = element;
    const hides = ref === undefined ? answerIn(shown.name, undefined) : theirs.get(ref);
    if (hides === undefined || hides.length === 0) return [];
    return [{ ...element, end: ends[index] ?? index + 1, holds: "value", choices: [], hides }];
  });
}
