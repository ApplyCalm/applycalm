// What a button that opens a list shows, which is the answer picked in it, hidden from a read as a
// field's value is where only the person gives it (README; ARCHITECTURE §4.4). A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import type { Frame, Page } from "playwright-core";
import { elementLinesOf, type Seen, tellsHow, withLists } from "./elements.ts";
import { type Element as Control, onlyTheirs } from "./guard/act.ts";
import { asksForOne, isPartOfId } from "./guard/id-parts.ts";
import { controlOfRef } from "./labelled-control.ts";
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

/** The buttons of `seen` that open a list, by what the page says of each `mayOpen` names. */
async function openingOf(
  tab: Page,
  seen: ReadonlyMap<string, Seen>,
  mayOpen: (name: string) => boolean,
): Promise<Opening[]> {
  const refs = [...seen].flatMap(([ref, { role, name }]) =>
    role === "button" && mayOpen(name) ? [ref] : [],
  );
  const found: Opening[] = [];
  for (let start = 0; start < refs.length; start += BATCH) {
    const batch = refs.slice(start, start + BATCH);
    const asked = batch.map(async (ref): Promise<Opening[]> => {
      const lookup = await withElement(tab, ref, async (element) => {
        const frame = await element.ownerFrame();
        return frame === null ? undefined : ofPage(frame, marksOf(element), undefined);
      });
      const marks = lookup.gone ? undefined : lookup.value;
      if (marks === undefined || marks.unread) return [[ref, undefined]];
      return marks.opens ? [[ref, marks]] : [];
    });
    found.push(...(await Promise.all(asked)).flat());
  }
  return found;
}

/** Whether `words` ask for one answer of the person's, as "Month of birth" does, and hold no more. */
function onlyAsks(words: string): boolean {
  const each = words.split(" ");
  const less = [each.slice(1), each.slice(0, -1)].map((some) => some.join(" "));
  return asksForOne(words) && !less.some((some) => some !== "" && asksForOne(some));
}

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
  if (marks === undefined || !/[\p{L}\p{N}]/u.test(value)) return isUnpicked(name) ? [] : [name];
  if (isUnpicked(value)) return [];
  const label = labelIn(name, marks);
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
 * leaves the button to those words alone, so its other buttons stay readable.
 */
async function isTheirs(
  tab: Page,
  [ref, marks]: Opening,
  { seen, asked }: { readonly seen: Seen; readonly asked: Seen },
): Promise<boolean> {
  const says = (control: Control) =>
    [seen.name, asked.name].some((name) =>
      onlyTheirs({ ...control, ...asked, name, role: "combobox" }),
    );
  const byRead = says({ ...seen, tag: "button", inForm: true });
  if (byRead || marks === undefined) return byRead;
  const lookup = await withElement(tab, ref, async (element) =>
    says(await controlOfRef(tab, ref, element, seen)),
  );
  return !lookup.gone && lookup.value;
}

/** Each button of `tree` that shows an answer only the person gives, and what the read hides of it. */
export async function captionsOf(
  tab: Page,
  tree: string,
  seen: ReadonlyMap<string, Seen>,
): Promise<Field[]> {
  if (![...seen.values()].some(({ role }) => role === "button")) return [];
  const frames = await Promise.all(tab.frames().map(buttonsOf));
  const opening = await openingOf(tab, seen, mayOpenIn(frames));
  if (opening.length === 0) return [];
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
    const hides = answerIn(nameOf(ref), marks);
    if (own === undefined || by === undefined || hides.length === 0) continue;
    if (await isTheirs(tab, button, { seen: own, asked: by })) theirs.set(ref, hides);
  }
  if (theirs.size === 0) return [];
  const ends = endsOf(tree.split("\n"));
  return elementLinesOf(tree).flatMap((element): Field[] => {
    const hides = theirs.get(element.ref ?? "");
    if (hides === undefined) return [];
    const end = ends[element.index] ?? element.index + 1;
    return [{ ...element, end, holds: "value", choices: [], hides }];
  });
}
