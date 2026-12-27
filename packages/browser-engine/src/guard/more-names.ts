// Whether a control is named as one that shows more of a list, as "Load more" and "Next page" are
// (ARCHITECTURE §4.4). A name proves nothing, so what the page sends after the press is held too.
import { fold } from "./fold.ts";
import { phrasesOf } from "./languages/shape.ts";
import { MORE_WORDS } from "./more-words.ts";
import { oddOnAButton } from "./odd.ts";

// No name or label of the lists is as long, and folding a page's own text takes time.
const LONGEST = 200;
const NUMBERS = /\d+/g;
const PAGE_NUMBER = /^\d{1,4}$/;

/** The letters of `name` with nothing between them, or undefined when it can't be read plainly. */
const lettersOf = (name: string): string | undefined =>
  name.length > LONGEST || oddOnAButton(name)
    ? undefined
    : fold(name).squashed.replaceAll(NUMBERS, "");

const named = (of: (words: (typeof MORE_WORDS)[number]) => string): ReadonlySet<string> =>
  new Set(
    MORE_WORDS.flatMap(of)
      .flatMap(phrasesOf)
      .map((name) => fold(name).squashed),
  );

const MORE = named(({ more }) => more);
const SOME = named(({ some }) => some);
const NEXT = named(({ next }) => next);
const PAGE = named(({ page }) => page);
const PAGERS = named(({ pager }) => pager);

const holdsNumber = (name: string): boolean => /\d/.test(fold(name).squashed);

/** Whether `label` says that what it names is a list's pager. */
export function isPager(label: string): boolean {
  const letters = lettersOf(label);
  return letters !== undefined && PAGERS.has(letters);
}

/** Where a control stands, which a name that does not say of what needs. */
export interface MorePlace {
  /** Inside a pager with a label. */
  readonly inPager: boolean;
  /** Right after a list of links. */
  readonly afterList: boolean;
}

/**
 * Whether a control named `name` shows more of a list. A lone "Next" and a page's number do so only
 * in a labelled pager, since a form's step has such names too, and "Show more" only after a list,
 * since it unfolds a text as well.
 */
export function showsMore(name: string, { inPager, afterList }: MorePlace): boolean {
  const letters = lettersOf(name);
  if (letters === undefined) return false;
  if (MORE.has(letters) || (afterList && SOME.has(letters))) return true;
  if (!inPager) return false;
  if (letters === "") return PAGE_NUMBER.test(fold(name).squashed);
  return NEXT.has(letters) || (PAGE.has(letters) && holdsNumber(name));
}

/**
 * Whether `words`, which a person sees on a control that shows more or in its place, say nothing
 * else: an arrow, a page's number, the pager's own label or such a name.
 */
export const saysNoMore = (words: string): boolean =>
  lettersOf(words) === "" || showsMore(words, { inPager: true, afterList: true }) || isPager(words);
