// What the guard reads of a control its page hides, for an act and for a read, so that both tell the
// person's own the same way (ARCHITECTURE §4.4). A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import type { ElementHandle, Page } from "playwright-core";
import { controlOf } from "./control.ts";
import { elementsOf, type Seen } from "./elements.ts";
import { type Element as Control, onlyTheirs } from "./guard/act.ts";
import { allOf, ofPage } from "./labelled-found.ts";
import { isOwnRef, keepJudged, type Own, ownOf, withWords } from "./labelled-refs.ts";
import { BATCH, type Lookup, withElement } from "./links.ts";
import { byOwnQuestion } from "./own-question.ts";
import { writtenOf } from "./written.ts";

/** The groups of the hidden control of `ref`: those the read shows it in, and those its page has it in. */
const groupsOf = (tab: Page, ref: string, { groups = [] }: Seen): string[] => [
  ...new Set([...groups, ...(ownOf(tab, ref)?.said.groups ?? [])]),
];

type Written = NonNullable<Control["written"]>;

/** The words the page wrote in each block of choices, read once for all those in it. */
type Blocks = Map<Own["pairs"], Map<number, Promise<Lookup<Written>>>>;

/** A page while a read of it is judged, or one act. */
export interface Judging {
  readonly tab: Page;
  readonly blocks: Blocks;
}

// A click that goes up through more than this in one block is left to the person.
const MOST_AROUND = 10;

/**
 * The words the page wrote in what a tick of `ref` presses, and in each element around that in its
 * block, by itself, as the click goes up through all of them.
 */
async function pressedOf(tab: Page, ref: string, { role }: Seen): Promise<Lookup<Written>> {
  let found: Written = [];
  for (let up = 0; up <= MOST_AROUND; up += 1) {
    const one = await withWords(tab, { ref, part: "words", up }, async (element) =>
      element === undefined ? [] : writtenOf(element, role),
    );
    // What it presses is gone, or else the block came.
    if (one.gone) return up === 0 ? one : { gone: false, value: found };
    found = both(found, one.value);
  }
  return { gone: false, value: "unread" };
}

/**
 * The words the page wrote beside the hidden control of `ref` where it has no label, which nothing
 * the page says of the control itself holds: all those of the block that holds both, which a style
 * sheet may write too, and those of each part of it that a tick presses. Choices that share a block
 * may each be asked about by any of its words.
 */
async function besideOf({ tab, blocks }: Judging, ref: string, seen: Seen) {
  const own = ownOf(tab, ref);
  const none: Lookup<Written> = { gone: false, value: [] };
  if (own === undefined || own.said.block === null) return none;
  const inFrame = blocks.get(own.pairs) ?? new Map<number, Promise<Lookup<Written>>>();
  blocks.set(own.pairs, inFrame);
  const whole =
    inFrame.get(own.said.block) ??
    withWords(tab, { ref, part: "block" }, async (element) =>
      element === undefined ? [] : writtenOf(element, seen.role),
    );
  inFrame.set(own.said.block, whole);
  const [block = none, pressed = none] = await allOf([whole, pressedOf(tab, ref, seen)]);
  const beside: Lookup<Written> =
    block.gone || pressed.gone
      ? { gone: true }
      : { gone: false, value: both(block.value, pressed.value) };
  return beside;
}

const bare = (words: string): string => words.replaceAll(/\s/g, "");

const both = (own: Written, beside: Written): Written =>
  own === "unread" || beside === "unread" ? "unread" : [...own, ...beside];

/**
 * What the guard reads of `element`, which the read showed as `seen` by `ref`. One its page hides
 * has the groups the page has it in as well, since its line stands where its label does.
 */
export async function controlIn(
  judging: Judging,
  ref: string,
  element: ElementHandle,
  seen: Seen,
): Promise<Control> {
  const { tab } = judging;
  if (!isOwnRef(ref)) return controlOf(element, await byOwnQuestion(element, seen));
  const groups = groupsOf(tab, ref, seen);
  const drawn = ownOf(tab, ref)?.said.drawn;
  const control = await controlOf(element, { ...seen, groups });
  const found = await besideOf(judging, ref, seen);
  // Words that went are no reason to call the control the person's, as no act takes one whose block
  // is another now (`stillDrawn`).
  const beside = found.gone ? [] : found.value;
  const written = both(control.written ?? [], beside);
  // The name of a group may say that its form sends, and is no part of what the box says, unless it
  // holds the words of the box too.
  const named = new Set(groups.map(bare));
  const says = (words: string) => (drawn ?? []).some((each) => bare(words).includes(bare(each)));
  const styled =
    beside === "unread" ? [] : beside.filter((words) => !named.has(bare(words)) || says(words));
  return { ...control, written, styled, hidden: true, ...(drawn === undefined ? {} : { drawn }) };
}

/** The same for an act, which reads the page anew. */
export const controlOfRef = (
  tab: Page,
  ref: string,
  element: ElementHandle,
  seen: Seen,
): Promise<Control> => controlIn({ tab, blocks: new Map() }, ref, element, seen);

/**
 * What tells whose the hidden control `element` is, which the read showed as `seen` by `ref`. A page
 * may hide hundreds, so it is asked for no more than its words, unless the control says itself that
 * it is on or off, which the guard reads as an answer the page draws. Nothing when its words went.
 */
async function wordsOf(judging: Judging, ref: string, element: ElementHandle, seen: Seen) {
  const { tab } = judging;
  const said = ownOf(tab, ref)?.said;
  const beside = await besideOf(judging, ref, seen);
  if (beside.gone) return undefined;
  if (said === undefined || said.saysState) return controlIn(judging, ref, element, seen);
  const { type, autocomplete, placeholder } = said;
  return {
    ...seen,
    groups: groupsOf(tab, ref, seen),
    hidden: true,
    tag: "input",
    // Whether it can send a form tells nothing of whose it is.
    inForm: true,
    ...(type === null ? {} : { type }),
    ...(autocomplete === null ? {} : { autocomplete }),
    ...(placeholder === null ? {} : { placeholder }),
    written: both(await writtenOf(element, seen.role), beside.value),
  };
}

/** Whether only the person fills the control `ref` names, as when its page breaks what tells. */
async function isTheirs(judging: Judging, ref: string, seen: Seen): Promise<Lookup<boolean>> {
  const { tab } = judging;
  const frame = ownOf(tab, ref)?.frame;
  if (frame === undefined) return { gone: true };
  const asked = withElement(tab, ref, async (element) => {
    const words = await wordsOf(judging, ref, element, seen);
    return words && onlyTheirs(words);
  });
  const said = await ofPage(frame, asked, { gone: false, value: true });
  return said.gone || said.value === undefined ? { gone: true } : { ...said, value: said.value };
}

/** Whether only the person fills each control of `batch`, or nothing when one went. */
async function judge(judging: Judging, batch: readonly (readonly [string, Seen])[]) {
  const judged = await allOf(batch.map(([ref, seen]) => isTheirs(judging, ref, seen)));
  const said = judged.flatMap((each, at): [string, boolean][] => {
    const ref = batch[at]?.[0];
    return each.gone || ref === undefined ? [] : [[ref, each.value]];
  });
  return said.length === batch.length ? said : undefined;
}

/**
 * The refs of the hidden controls of `tree`, a read of `tab`, that only the person fills, or nothing
 * when one of them went meanwhile.
 */
export async function theirsIn(tab: Page, tree: string): Promise<Set<string> | undefined> {
  const hidden = [...elementsOf(tree)].filter(([ref]) => isOwnRef(ref));
  // The question over some choices may be another since the guard was asked of them.
  const others = hidden.filter(([ref, { under }]) => {
    const theirs = ownOf(tab, ref)?.theirs;
    return theirs === undefined || (under !== undefined && !theirs);
  });
  const judging: Judging = { tab, blocks: new Map() };
  for (let start = 0; start < others.length; start += BATCH) {
    const said = await judge(judging, others.slice(start, start + BATCH));
    if (said === undefined) return undefined;
    keepJudged(tab, new Map(said));
  }
  return new Set(hidden.flatMap(([ref]) => (ownOf(tab, ref)?.theirs === true ? [ref] : [])));
}
