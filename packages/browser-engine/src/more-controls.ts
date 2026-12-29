// Which controls of a page may show more of its list, by the page's own read (ARCHITECTURE §6.6). It
// only finds them. The guard decides on each as it is pressed (show-more.ts).
import { elementLinesOf } from "./elements.ts";
import { keyPartsOf, partsOf } from "./read-line.ts";
import { showsMore } from "./guard/more-names.ts";

export interface MoreControlFound {
  readonly ref: string;
  /** Whether its name alone says so. "Show more" and "Next" say it only in the right place. */
  readonly sure: boolean;
}

const PRESSED = new Set(["button", "link"]);

/** Whether the page switched off the element of `line`, as it does Next on its last page. */
const isOff = (line = ""): boolean =>
  keyPartsOf(partsOf(line)?.key ?? "")?.attributes.includes("[disabled]") === true;

/** The controls of the page read as `tree` that may show more of its list, the surest first. */
export function moreControls(tree: string): readonly MoreControlFound[] {
  const raw = tree.split("\n");
  const found = elementLinesOf(tree).flatMap(({ index, ref, seen: { role, name } }) => {
    if (ref === undefined || !PRESSED.has(role) || isOff(raw[index])) return [];
    if (!showsMore(name, { inPager: true, afterList: true })) return [];
    return [{ ref, sure: showsMore(name, { inPager: false, afterList: false }) }];
  });
  return [...found.filter(({ sure }) => sure), ...found.filter(({ sure }) => !sure)];
}
