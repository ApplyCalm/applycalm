// Shows the agent the radio buttons, boxes and file fields a page hides and draws on a label, a
// button or a link, each as what it is, with a ref (ARCHITECTURE §4.2). One that nothing a person
// sees stands for is left out, as a trap for programs is, and one only the person fills has no ref.
import type { Page } from "playwright-core";
import { theirsIn } from "./labelled-control.ts";
import type { Seen } from "./elements.ts";
import { allOf, foundIn, type Held, ofPage } from "./labelled-found.ts";
import { placedIn } from "./labelled-place.ts";
import { giveRefs, ownOf, sameIn } from "./labelled-refs.ts";
import { linesOf, seenWith, withControls, withoutRefs } from "./labelled-tree.ts";
import { readSettled } from "./settled.ts";

const letGo = (held: ReadonlySet<Held>) => Promise.all(Array.from(held, (each) => each.dispose()));

/**
 * `tree`, a read of `tab`, with the controls its page hides and draws on something else, each with
 * a ref of its own unless it is the person's, or nothing when an element of the read went meanwhile.
 */
async function withLabelled(tab: Page, tree: string): Promise<string | undefined> {
  const held = new Set<Held>();
  try {
    const inFrames = await allOf(tab.frames().map((frame) => foundIn(frame, held)));
    const found = inFrames.filter((each) => each !== undefined);
    const refs = await giveRefs(tab, found);
    // The refs hold these from here on.
    for (const { pairs } of found) held.delete(pairs);
    if (found.length === 0) return tree;
    const lines = linesOf(tree);
    const inEach = await allOf(
      found.map((each, index) => placedIn(tab, each, lines, refs[index] ?? [])),
    );
    const placed = inEach.filter((each) => each !== undefined).flat();
    if (inEach.includes(undefined)) return undefined;
    const theirs = await theirsIn(tab, withControls(tree, placed));
    return theirs && withControls(tree, withoutRefs(placed, theirs));
  } finally {
    await letGo(held);
  }
}

// A page that keeps drawing its parts anew is read without the controls it hides after these.
const TRIES = 2;

/** Playwright's tree of `tab`, and `tree`, the same one with the controls its page hides. */
async function readBoth(tab: Page, left = TRIES): Promise<{ bare: string; tree: string }> {
  const bare = await tab.ariaSnapshot({ mode: "ai" });
  const tree = left === 0 ? bare : await withLabelled(tab, bare);
  return tree === undefined ? readBoth(tab, left - 1) : { bare, tree };
}

/** A read, and each element of it with a ref, as the guard judges it. */
export interface Labelled {
  readonly tree: string;
  readonly seen: ReadonlyMap<string, Seen>;
}

/**
 * Playwright's tree of `tab`, with the controls its page hides and draws on something else, once no
 * control has lost its ref since `before` (settled.ts).
 */
export async function readLabelled(
  tab: Page,
  before: ReadonlyMap<string, Seen> | undefined,
): Promise<Labelled> {
  let last = { bare: "", tree: "" };
  const read = async () => {
    last = await readBoth(tab);
    return last.tree;
  };
  const tree = await readSettled(read, before);
  return { tree, seen: seenWith(tree, last.bare) };
}

/**
 * Whether the page still hides the control of `ref` and draws the same words for it, so a page that
 * changed them gets no act meant for another.
 */
export async function stillDrawn(tab: Page, ref: string): Promise<boolean> {
  const own = ownOf(tab, ref);
  if (own === undefined) return false;
  const held = new Set<Held>();
  try {
    const found = await foundIn(own.frame, held);
    // The frame may show another document since, whose controls are all new.
    return found !== undefined && (await ofPage(own.frame, sameIn(own, found), false));
  } finally {
    await letGo(held);
  }
}
