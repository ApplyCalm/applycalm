// What the guard reads of a control its page hides, for an act and for a read, so that both tell the
// person's own the same way (ARCHITECTURE §4.4). A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import type { ElementHandle, Page } from "playwright-core";
import { controlOf } from "./control.ts";
import { elementsOf, type Seen } from "./elements.ts";
import { type Element as Control, onlyTheirs } from "./guard/act.ts";
import { allOf, ofPage } from "./labelled-found.ts";
import { isOwnRef, keepJudged, ownOf, withWords } from "./labelled-refs.ts";
import { BATCH, type Lookup, withElement } from "./links.ts";
import { byOwnQuestion } from "./own-question.ts";
import { writtenOf } from "./written.ts";

/** The groups of the hidden control of `ref`: those the read shows it in, and those its page has it in. */
const groupsOf = (tab: Page, ref: string, { groups = [] }: Seen): string[] => [
  ...new Set([...groups, ...(ownOf(tab, ref)?.said.groups ?? [])]),
];

type Written = NonNullable<Control["written"]>;

/**
 * The words the page wrote beside the hidden control of `ref` where it has no label, which nothing
 * the page says of the control itself holds. A style sheet may write them on what holds both.
 */
const besideOf = (tab: Page, ref: string, { role }: Seen): Promise<Lookup<Written>> =>
  withWords(tab, { ref, part: "block" }, async (block) =>
    block === undefined ? [] : writtenOf(block, role),
  );

const bare = (words: string): string => words.replaceAll(/\s/g, "");

const both = (own: Written, beside: Written): Written =>
  own === "unread" || beside === "unread" ? "unread" : [...own, ...beside];

/**
 * What the guard reads of `element`, which the read showed as `seen` by `ref`. One its page hides
 * has the groups the page has it in as well, since its line stands where its label does.
 */
export async function controlOfRef(
  tab: Page,
  ref: string,
  element: ElementHandle,
  seen: Seen,
): Promise<Control> {
  if (!isOwnRef(ref)) return controlOf(element, await byOwnQuestion(element, seen));
  const groups = groupsOf(tab, ref, seen);
  const drawn = ownOf(tab, ref)?.said.drawn;
  const control = await controlOf(element, { ...seen, groups });
  const found = await besideOf(tab, ref, seen);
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

/**
 * What tells whose the hidden control `element` is, which the read showed as `seen` by `ref`. A page
 * may hide hundreds, so it is asked for no more than its words, unless the control says itself that
 * it is on or off, which the guard reads as an answer the page draws. Nothing when its words went.
 */
async function wordsOf(tab: Page, ref: string, element: ElementHandle, seen: Seen) {
  const said = ownOf(tab, ref)?.said;
  const beside = await besideOf(tab, ref, seen);
  if (beside.gone) return undefined;
  if (said === undefined || said.saysState) return controlOfRef(tab, ref, element, seen);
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
async function isTheirs(tab: Page, ref: string, seen: Seen): Promise<Lookup<boolean>> {
  const frame = ownOf(tab, ref)?.frame;
  if (frame === undefined) return { gone: true };
  const asked = withElement(tab, ref, async (element) => {
    const words = await wordsOf(tab, ref, element, seen);
    return words && onlyTheirs(words);
  });
  const said = await ofPage(frame, asked, { gone: false, value: true });
  return said.gone || said.value === undefined ? { gone: true } : { ...said, value: said.value };
}

/** Whether only the person fills each control of `batch`, or nothing when one went. */
async function judge(tab: Page, batch: readonly (readonly [string, Seen])[]) {
  const judged = await allOf(batch.map(([ref, seen]) => isTheirs(tab, ref, seen)));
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
  for (let start = 0; start < others.length; start += BATCH) {
    const said = await judge(tab, others.slice(start, start + BATCH));
    if (said === undefined) return undefined;
    keepJudged(tab, new Map(said));
  }
  return new Set(hidden.flatMap(([ref]) => (ownOf(tab, ref)?.theirs === true ? [ref] : [])));
}
