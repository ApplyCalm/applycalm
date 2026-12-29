// The answer a list the page draws shows by a name alone, as select2's text box inside it does, which
// a read hides as it hides a field's value (values.ts). A change here is the owner's to read line by
// line (AGENTS.md, rule 28).
import { type ElementLine, elementLinesOf } from "./elements.ts";
import { LIST_ROLES } from "./read-roles.ts";
import { isAnswer } from "./unpicked.ts";

/**
 * The names in `tree` that may be an answer picked in the list around them, by the place of their
 * lines: those of what stands in a list and is no option of it, holds none and is not named as the
 * list is.
 */
export function answersInside(tree: string): ReadonlyMap<number, string> {
  const answers = new Map<number, string>();
  let around: readonly ElementLine[] = [];
  for (const element of elementLinesOf(tree)) {
    const { index, depth, seen } = element;
    around = around.filter((outer) => outer.depth < depth);
    // What holds an option groups them, as "Africa" does over its countries.
    if (seen.role === "option") for (const outer of around) answers.delete(outer.index);
    const list = around.findLast((outer) => LIST_ROLES.has(outer.seen.role))?.seen;
    const inList = list !== undefined && list.role !== "option" && !LIST_ROLES.has(seen.role);
    if (inList && seen.name !== list.name && isAnswer(seen.name)) answers.set(index, seen.name);
    around = [...around, element];
  }
  return answers;
}
