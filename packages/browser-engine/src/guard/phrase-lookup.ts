// Picks out of the language tables the few phrases a text may hold, by the letters each starts with,
// so a pattern is made of those alone and never of every language's (phrases.ts). A phrase left out
// is one whose first letters the text does not hold, so no answer hangs on it.
import { type Folded, holdsOther, type Letters } from "./fold.ts";

/** Where a phrase starts in a text: with a word, inside one, or in the text without spaces. */
export type Place = "word" | "inside" | "run";

/** The letters every form of a phrase starts with, and where they stand. */
export interface Lead {
  readonly place: Place;
  readonly letters: string;
}

interface Entry<Item> extends Lead {
  readonly item: Item;
  /** Its place in the list, as a pattern tries its phrases in the order of their table. */
  readonly at: number;
  /** Its letters up to a space in them, which one word holds. */
  readonly first: string;
}
type Entries<Item> = readonly Entry<Item>[];
type Shelf<Item> = ReadonlyMap<string, Entries<Item>>;

/** `entries` at `place` by the first two letters of each, or by the one it has. */
const shelfOf = <Item>(entries: Entries<Item>, place: Place): Shelf<Item> =>
  Map.groupBy(
    entries.filter((entry) => entry.place === place),
    ({ first }) => first.slice(0, 2),
  );

const onShelf = <Item>(shelf: Shelf<Item>, keys: Iterable<string>): Entry<Item>[] =>
  [...keys].flatMap((key) => shelf.get(key) ?? []);

// The words kept, and the longest of them, as a page can make up as many as it likes.
const MOST_WORDS = 500;
const LONGEST_WORD = 30;

// As few as these are looked for one by one, sooner than a text's letters are put in pairs.
const FEW = 8;

type Finding<Item> = (text: Folded, found: Set<Entry<Item>>) => void;

/** What adds to `found` the `entries` whose first letters a text holds. */
function shelved<Item>(entries: Entries<Item>): Finding<Item> {
  const [starting, inside] = [shelfOf(entries, "word"), shelfOf(entries, "inside")];
  const running = entries.filter(({ place }) => place === "run");
  const inRun = running.length > FEW ? shelfOf(running, "run") : undefined;
  const inWord = (word: Letters): Entries<Item> => [
    ...onShelf(starting, [word.text.slice(0, 1), word.text.slice(0, 2)]).filter(({ first }) =>
      word.text.startsWith(first),
    ),
    ...(inside.size === 0 ? [] : onShelf(inside, word.pairs())).filter(({ first }) =>
      word.text.includes(first),
    ),
  ];
  const known = new Map<string, Entries<Item>>();
  const ofWord = (word: Letters): Entries<Item> => {
    const before = known.get(word.text);
    if (before !== undefined) return before;
    const found = inWord(word);
    if (known.size >= MOST_WORDS) known.clear();
    if (word.text.length <= LONGEST_WORD) known.set(word.text, found);
    return found;
  };
  // Most texts hold none, so nothing is made for them.
  return ({ words, run }, found) => {
    for (const word of words) for (const entry of ofWord(word)) found.add(entry);
    for (const entry of inRun === undefined ? running : onShelf(inRun, run.pairs()))
      if (run.text.includes(entry.letters)) found.add(entry);
  };
}

/** What finds those of `items` whose first letters a text holds, in their own order. */
export function lookupOf<Item extends { readonly text: string }>(
  items: readonly Item[],
  leadOf: (item: Item) => Lead,
): (text: Folded) => readonly Item[] {
  const listed = (other: boolean) =>
    shelved(
      items.flatMap((item, at) => {
        if (holdsOther(item.text) !== other) return [];
        const lead = leadOf(item);
        const [first = ""] = lead.letters.split(" ", 1);
        return [{ ...lead, item, at, first }];
      }),
    );
  let latin: Finding<Item> | undefined;
  let others: Finding<Item> | undefined;
  return (text) => {
    const found = new Set<Entry<Item>>();
    latin ??= listed(false);
    latin(text, found);
    if (text.other) {
      // A text of English words makes nothing ready of the languages of other scripts.
      others ??= listed(true);
      others(text, found);
    }
    if (found.size === 0) return [];
    return [...found].toSorted((one, other) => one.at - other.at).map(({ item }) => item);
  };
}
