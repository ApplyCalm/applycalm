// What a button that opens a list shows, which is the answer picked in it, hidden from a read as a
// field's value is where only the person gives it (README; ARCHITECTURE §4.4). A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import type { Frame, Page } from "playwright-core";
import { elementLinesOf, elementsOf, type Seen, tellsHow, withLists } from "./elements.ts";
import { type Element as Control, onlyTheirs } from "./guard/act.ts";
import { asksForOne, isPartOfId } from "./guard/id-parts.ts";
import { controlOfRef } from "./labelled-control.ts";
import { ofPage } from "./labelled-found.ts";
import { isOwnRef } from "./labelled-refs.ts";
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
import { cutName, endsOf, type Field } from "./values.ts";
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

/** A button of the read that opens a list, or may, with no marks when the page didn't tell. */
type Opening = readonly [ref: string, marks: Marks | undefined];

/** The ref made up for the button on the line at `index`, which the read gave none. */
const atLine = (index: number) => `line${index}`;
// A button's role and name on its line, before its attributes.
const BUTTON_KEY = /^( *- '?button(?: "(?:[^"\\]|\\.)*")?)/;

/** Those of the buttons `refs` name that open a list, or nothing when one of them is gone. */
async function openingOf(tab: Page, refs: readonly string[]): Promise<Opening[] | undefined> {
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
      return marks.opens ? [[ref, marks]] : [];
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
/** Whether `words` on a button are no answer: how to choose one, or only what is asked. */
const isUnpicked = (words: string): boolean =>
  tellsHow(words) || (!DIGIT.test(words) && (isPartOfId(words) || onlyAsks(words)));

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
  if (label === name) return [value];
  const rest = name.slice(label?.length ?? 0).replace(/^[^\p{L}\p{M}\p{N}]+/u, "");
  const hides = label === undefined ? [value] : [rest, value];
  const kept = cutName(name, hides)?.replace(/\[hidden\]$/, "");
  // Words before the answer that no label holds may be of the answer too.
  const isTold = kept !== undefined && (label !== undefined || isUnpicked(kept.trim()));
  return isTold ? hides : [name];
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
      onlyTheirs({ ...control, ...asked, name, role: "combobox" }),
    );
  const byRead = says({ ...seen, tag: "button", inForm: true });
  if (byRead || marks === undefined) return byRead;
  const lookup = await withElement(tab, ref, async (element) =>
    says(await controlOfRef(tab, ref, element, seen)),
  );
  return lookup.gone ? undefined : lookup.value;
}

/**
 * What the read shows of each button of `opening`, asked by the words of its label. One with no ref,
 * as a button that takes no press has none, is read in `tree` with a ref made up for its line, and
 * without the controls the page hides, which would part it from its question (labelled-tree.ts).
 */
function askedOf(
  tree: string,
  seen: ReadonlyMap<string, Seen>,
  opening: readonly Opening[],
  nameOf: (ref: string) => string,
): (ref: string) => Seen | undefined {
  const lists = new Map(
    opening.map(([ref, marks]) => [
      ref,
      marks === undefined ? partAtStart(nameOf(ref)) : askedBy(nameOf(ref), marks),
    ]),
  );
  const byRef = withLists(seen, lists);
  if (opening.every(([ref]) => seen.has(ref))) return (ref) => byRef.get(ref);
  const lines = tree.split("\n");
  for (const { index, ref } of elementLinesOf(tree)) {
    const line = lines[index] ?? "";
    if (ref !== undefined && isOwnRef(ref)) lines[index] = "";
    else if (lists.has(atLine(index)))
      lines[index] = line.replace(BUTTON_KEY, `$1 [ref=${atLine(index)}]`);
  }
  const byLine = elementsOf(lines.join("\n"), lists);
  return (ref) => byRef.get(ref) ?? byLine.get(ref);
}

/**
 * Each button of `tree` that shows an answer only the person gives, and what the read hides of it,
 * or nothing when one of its buttons went while it was read.
 */
export async function captionsOf(
  tab: Page,
  tree: string,
  seen: ReadonlyMap<string, Seen>,
): Promise<Field[] | undefined> {
  const lines = elementLinesOf(tree);
  if (!lines.some((line) => line.seen.role === "button")) return [];
  const mayOpen = mayOpenIn(await Promise.all(tab.frames().map(buttonsOf)));
  const buttons = new Map(
    lines.flatMap(({ index, ref = atLine(index), seen: { role, name } }) =>
      role === "button" && mayOpen(name) ? [[ref, name] as const] : [],
    ),
  );
  const [refs, bare] = [[...buttons.keys()], (ref: string) => !seen.has(ref)];
  const found = await openingOf(
    tab,
    refs.filter((ref) => !bare(ref)),
  );
  if (found === undefined) return undefined;
  const opening = [...found, ...refs.filter(bare).map((ref): Opening => [ref, undefined])];
  if (opening.length === 0) return [];
  const nameOf = (ref: string) => buttons.get(ref) ?? "";
  const asked = askedOf(tree, seen, opening, nameOf);
  const theirs = new Map<string, readonly string[]>();
  for (const button of opening) {
    const [ref, marks] = button;
    const hides = answerIn(nameOf(ref), marks);
    const by = asked(ref);
    if (by === undefined || hides.length === 0) continue;
    const own = seen.get(ref) ?? { ...by, name: nameOf(ref) };
    const persons = await isTheirs(tab, button, { seen: own, asked: by });
    if (persons === undefined) return undefined;
    if (persons) theirs.set(ref, hides);
  }
  if (theirs.size === 0) return [];
  const ends = endsOf(tree.split("\n"));
  return lines.flatMap((element): Field[] => {
    const hides = theirs.get(element.ref ?? atLine(element.index));
    if (hides === undefined) return [];
    const end = ends[element.index] ?? element.index + 1;
    return [{ ...element, end, holds: "value", choices: [], hides }];
  });
}
