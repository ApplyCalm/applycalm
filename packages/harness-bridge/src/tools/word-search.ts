// How a tool finds what the person saved by the words of a query. A change here is the owner's to
// read line by line (AGENTS.md, rule 28).
const folded = (text: string): string => text.normalize("NFKC").toLocaleLowerCase();

/**
 * The `items` whose text holds a word of `query`, most words first, each kind of tie in saved
 * order. An empty query gives every item.
 */
export function byWords<Item>(
  items: readonly Item[],
  query: string,
  textOf: (item: Item) => string,
): Item[] {
  const words = folded(query)
    .split(/\s+/)
    .filter((word) => word !== "");
  if (words.length === 0) return [...items];
  return items
    .map((item) => {
      const text = folded(textOf(item));
      return { item, score: words.filter((word) => text.includes(word)).length };
    })
    .filter((found) => found.score > 0)
    .toSorted((a, b) => b.score - a.score)
    .map((found) => found.item);
}
