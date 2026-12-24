// Whether a read shows a form in English, for the few names that say one thing there and a private
// number on other forms, as "Pincode" is India's postal code and a Dutch bank's secret
// (ARCHITECTURE §4.4). It goes by the names of the other fields. The language a page says it is in
// counts for nothing, as a page may say it wrong.
import type { ElementLine, Seen } from "./elements.ts";
import { isEnglish } from "./guard/english.ts";
import { hangsOnTheForm } from "./guard/other-meanings.ts";

// A form has at least this many other fields named in English, and three for each named otherwise.
const FEWEST = 3;
const LETTER = /\p{L}/u;

const askedBy = ({ name, beside, groups = [] }: Seen): string[] =>
  [name, beside ?? "", ...groups].filter((words) => LETTER.test(words));

/** `found` with each name that hangs on the form's language marked where that is English. */
export function markedByForm(
  found: readonly ElementLine[],
  asks: ReadonlySet<string>,
): ElementLine[] {
  const hangs = ({ seen }: ElementLine) => asks.has(seen.role) && hangsOnTheForm(seen.name);
  if (!found.some(hangs)) return [...found];
  const others = found.filter((element) => asks.has(element.seen.role) && !hangs(element));
  const names = new Set(others.map(({ seen }) => seen.name).filter((name) => LETTER.test(name)));
  const english = [...names].filter(isEnglish).length;
  if (english < FEWEST || english < FEWEST * (names.size - english)) return [...found];
  return found.map((element) => {
    const { seen } = element;
    const plain = askedBy(seen).every((words) => words === seen.name || isEnglish(words));
    return hangs(element) && plain ? { ...element, seen: { ...seen, inEnglish: true } } : element;
  });
}
