// Waits for a page that takes no press for a moment, as some do from each scroll until a little
// after it. Playwright gives no ref to what takes no press, so a read in that moment would leave the
// agent nothing to act on, and would hide each field's value as if the field were the person's.
import { setTimeout } from "node:timers/promises";
import { elementLinesOf, type Seen } from "./elements.ts";
import { keyOf } from "./values.ts";

// The roles of what a person fills or presses.
const CONTROLS = new Set([
  "button",
  "checkbox",
  "combobox",
  "link",
  "listbox",
  "radio",
  "searchbox",
  "slider",
  "spinbutton",
  "switch",
  "textbox",
]);
// The longest a read waits. A page that takes no press for longer keeps the person out too, so it
// is read as it is, and what it keeps from them has no ref.
const MOST_MS = 1000;
const POLL_MS = 50;

/** What the last read of the document showed, by ref, or nothing before its first read. */
type Before = ReadonlyMap<string, Seen> | undefined;

/**
 * Whether `tree` shows a control with no ref in place of one that had a ref in the last read. With
 * no read before it, whether it shows controls and none has a ref.
 */
export function lostRef(before: Before, tree: string): boolean {
  const controls = elementLinesOf(tree).filter(({ seen }) => CONTROLS.has(seen.role));
  if (before === undefined)
    return controls.length > 0 && controls.every(({ ref }) => ref === undefined);
  // A page can show a link twice and never let one of the two be pressed, so a ref is lost only
  // when fewer controls of its role and name have one.
  const missing = new Map<string, number>();
  const count = (seen: Seen, by: number) =>
    missing.set(keyOf(seen), (missing.get(keyOf(seen)) ?? 0) + by);
  for (const seen of before.values()) count(seen, 1);
  for (const { ref, seen } of controls) if (ref !== undefined) count(seen, -1);
  return controls.some(({ ref, seen }) => ref === undefined && (missing.get(keyOf(seen)) ?? 0) > 0);
}

/** Reads with `read` until no control has lost its ref since `before`, or `most` ms have passed. */
export async function readSettled(
  read: () => Promise<string>,
  before: Before,
  most = MOST_MS,
): Promise<string> {
  const deadline = Date.now() + most;
  let tree = await read();
  while (lostRef(before, tree) && Date.now() < deadline) {
    await setTimeout(POLL_MS);
    tree = await read();
  }
  return tree;
}
