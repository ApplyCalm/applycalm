// The answer a list the page draws shows by a name alone, as select2's text box inside it does, which
// a read hides as it hides a field's value (values.ts). A change here is the owner's to read line by
// line (AGENTS.md, rule 28).
import { type ElementLine, elementLinesOf } from "./elements.ts";
import { GROUP_ROLES, LIST_ROLES } from "./read-roles.ts";
import { isAnswerIn } from "./unpicked.ts";

// What a list holds to choose or to press, whose name is a choice or tells what it does.
const CHOICES: ReadonlySet<string> = new Set(
  "checkbox gridcell link menuitem menuitemcheckbox menuitemradio radio row switch tab treeitem".split(
    " ",
  ),
);

/** A part inside a list whose name may be the answer picked in it. */
export interface Inside extends ElementLine {
  /** The place of the list's line. */
  readonly list: number;
}

/**
 * The parts of `tree` whose names may be the answer picked in the combobox they stand in: those that
 * are no option, no choice and no group, and stand in no button. A button may be a chip or only
 * press something, which the page tells.
 */
export function answersInside(tree: string): readonly Inside[] {
  const answers: Inside[] = [];
  let around: readonly ElementLine[] = [];
  for (const element of elementLinesOf(tree)) {
    const { depth, seen } = element;
    around = around.filter((outer) => outer.depth < depth);
    const list = around.findLast((outer) => LIST_ROLES.has(outer.seen.role));
    const inButton = around.some(
      (outer) => outer.seen.role === "button" && outer.index > (list?.index ?? 0),
    );
    const isPart = ![LIST_ROLES, GROUP_ROLES, CHOICES].some((roles) => roles.has(seen.role));
    if (list?.seen.role === "combobox" && isPart && !inButton && isAnswerIn(seen.name, list.seen))
      answers.push({ ...element, list: list.index });
    around = [...around, element];
  }
  return answers;
}
