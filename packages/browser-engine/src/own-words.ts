// The words of a list that only its own parts name, where the agent's read shows none of them, as of
// select2's before a choice. The guard judges them as its name, and an act holds the list to them
// (still-named.ts). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle } from "playwright-core";
import { type Seen } from "./elements.ts";
import { spaced } from "./read-line.ts";

// A list named by more parts than this is left to the person.
const MOST_PARTS = 20;

/** `text` as Playwright writes it in a name. */
export const asRead = (text: string) => spaced(text.replaceAll(/[\u200B\u00AD]/g, ""));

/**
 * What `element` holds of the words that name it, where the read shows a text box inside it without
 * its words. Playwright reads these in its isolated world, which the page cannot change.
 */
export async function ownWords(
  element: ElementHandle,
  { inside }: Seen,
): Promise<Pick<Seen, "inside">> {
  if (inside?.length !== 0) return {};
  const ids = ((await element.getAttribute("aria-labelledby")) ?? "").split(/\s+/);
  const words = [...new Set(ids)].slice(0, MOST_PARTS).map(async (id) => {
    const part = id === "" ? null : await element.$(`[id=${JSON.stringify(id)}]`);
    try {
      return asRead((await part?.textContent()) ?? "");
    } finally {
      await part?.dispose();
    }
  });
  return { inside: (await Promise.all(words)).filter((one) => one !== "") };
}
