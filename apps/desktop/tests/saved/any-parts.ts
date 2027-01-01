// The parts of a form that open and close, as the agent's read shows them, and which one to open
// next. Each is a heading that holds a button, which reads [expanded] while its part is open.
import { elementLinesOf } from "@applycalm/browser-engine/elements";

interface Part {
  /** Its name and its place among the parts of that name, as a page may draw its button anew. */
  readonly key: string;
  readonly ref: string;
  readonly name: string;
  readonly isOpen: boolean;
}

/** The parts that were open or opened so far, and how many presses that took. */
export interface Opened {
  readonly keys: Set<string>;
  presses: number;
}

/** The parts of `tree`, in the page's order. */
export function partsIn(tree: string): readonly Part[] {
  const lines = tree.split("\n");
  const each = elementLinesOf(tree);
  const counts = new Map<string, number>();
  return each.flatMap(({ index, depth, ref, seen: { role, name } }, at) => {
    const over = each[at - 1];
    const isHead = over?.seen.role === "heading" && over.depth < depth;
    if (ref === undefined || role !== "button" || !isHead) return [];
    const nth = counts.get(name) ?? 0;
    counts.set(name, nth + 1);
    const isOpen = lines[index]?.includes("[expanded]") === true;
    return [{ key: `${name} ${nth}`, ref, name, isOpen }];
  });
}

/** The parts that `tree` shows open, by their keys. */
export const openIn = (tree: string): readonly string[] =>
  partsIn(tree).flatMap(({ key, isOpen }) => (isOpen ? [key] : []));

/**
 * The next closed part to open, each once, which counts as opened from now. One that was open and
 * closed again as another opened is done. A page that names its parts anew ends it all the same.
 */
export function nextPart(parts: readonly Part[], opened: Opened): Part | undefined {
  for (const { key, isOpen } of parts) if (isOpen) opened.keys.add(key);
  const next = parts.find(({ key }) => !opened.keys.has(key));
  if (next === undefined || opened.presses >= parts.length) return undefined;
  opened.keys.add(next.key);
  opened.presses += 1;
  return next;
}
