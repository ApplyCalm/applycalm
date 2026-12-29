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
 * `own`, the words the page wrote for the hidden control of `ref`, with those it wrote beside one
 * with no label, which nothing the page says of the control itself holds.
 */
async function withBeside(tab: Page, ref: string, own: Written, { role }: Seen): Promise<Written> {
  const beside = await withWords(tab, ref, async (words) =>
    words === undefined ? [] : writtenOf(words, role),
  );
  // Words that went are no reason to call the control the person's: no act takes one without them.
  const said = beside.gone ? [] : beside.value;
  return own === "unread" || said === "unread" ? "unread" : [...own, ...said];
}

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
  const written = await withBeside(tab, ref, control.written ?? [], seen);
  return { ...control, written, hidden: true, ...(drawn === undefined ? {} : { drawn }) };
}

/**
 * What tells whose the hidden control `element` is, which the read showed as `seen` by `ref`. A page
 * may hide hundreds, so it is asked for no more than its words, unless the control says itself that
 * it is on or off, which the guard reads as an answer the page draws.
 */
async function wordsOf(tab: Page, ref: string, element: ElementHandle, seen: Seen) {
  const said = ownOf(tab, ref)?.said;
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
    written: await withBeside(tab, ref, await writtenOf(element, seen.role), seen),
  };
}

/** Whether only the person fills the control `ref` names, as when its page breaks what tells. */
async function isTheirs(tab: Page, ref: string, seen: Seen): Promise<Lookup<boolean>> {
  const frame = ownOf(tab, ref)?.frame;
  if (frame === undefined) return { gone: true };
  const asked = withElement(tab, ref, async (element) =>
    onlyTheirs(await wordsOf(tab, ref, element, seen)),
  );
  return ofPage(frame, asked, { gone: false, value: true });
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
  const others = hidden.filter(([ref]) => ownOf(tab, ref)?.theirs === undefined);
  for (let start = 0; start < others.length; start += BATCH) {
    const said = await judge(tab, others.slice(start, start + BATCH));
    if (said === undefined) return undefined;
    keepJudged(tab, new Map(said));
  }
  return new Set(hidden.flatMap(([ref]) => (ownOf(tab, ref)?.theirs === true ? [ref] : [])));
}
