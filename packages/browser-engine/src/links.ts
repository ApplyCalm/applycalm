// The links of a read, each with the address it points to, by which the guard opens a link
// (ARCHITECTURE §4.4, layer 1). ApplyCalm loads a link's address and never clicks it.
import type { ElementHandle, Page } from "playwright-core";
import { isOwnRef, withOwn } from "./labelled-refs.ts";

// A link's own line in Playwright's tree, in single quotes when its name holds ": ", " #", a brace
// or a backtick. Its name is quoted before its ref, and text on a page cannot start a line.
const LINK_LINE = /^ *- '?link\b.*\[ref=([a-z0-9]+)\]/;

/** The refs of the links in `tree`, in the order the tree shows them. */
export const linkRefsOf = (tree: string): string[] =>
  tree.split("\n").flatMap((line) => LINK_LINE.exec(line)?.[1] ?? []);

/** How long an element a read has just named has to be found, before it counts as gone. */
const LOOKUP_MS = 2000;

/** What an element a ref names gave, or that the page no longer has it. */
export type Lookup<A> = { readonly gone: true } | { readonly gone: false; readonly value: A };

/** Uses the element `ref` names, and lets it go after. */
export async function withElement<A>(
  tab: Page,
  ref: string,
  use: (element: ElementHandle) => Promise<A>,
): Promise<Lookup<A>> {
  if (isOwnRef(ref)) return withOwn(tab, ref, use);
  let element: ElementHandle;
  try {
    element = await tab.locator(`aria-ref=${ref}`).elementHandle({ timeout: LOOKUP_MS });
  } catch (cause) {
    if (cause instanceof Error && cause.name === "TimeoutError") return { gone: true };
    throw cause;
  }
  try {
    return { gone: false, value: await use(element) };
  } finally {
    await element.dispose();
  }
}

/**
 * The address a link points to, as a click on it goes: against its document's base, the page's
 * <base> when it has one and else the address of the frame that holds it. Nothing for a link
 * with none.
 */
async function addressOf(link: ElementHandle): Promise<string | undefined> {
  const href = await link.getAttribute("href");
  const base = await link.evaluate((element) => element.baseURI);
  if (href === null || !URL.canParse(href, base)) return undefined;
  return new URL(href, base).href;
}

// Links are looked up this many at a time, so each one's time limit starts near its own turn.
export const BATCH = 100;

/** Each link of `tree` with its address, or nothing when one of them went while it was read. */
export async function linksOf(
  tab: Page,
  tree: string,
): Promise<ReadonlyMap<string, string> | undefined> {
  const refs = linkRefsOf(tree);
  const links = new Map<string, string>();
  for (let start = 0; start < refs.length; start += BATCH) {
    const batch = refs.slice(start, start + BATCH);
    const found = await Promise.all(batch.map((ref) => withElement(tab, ref, addressOf)));
    for (const [index, lookup] of found.entries()) {
      if (lookup.gone) return undefined;
      const ref = batch[index];
      if (ref !== undefined && lookup.value !== undefined) links.set(ref, lookup.value);
    }
  }
  return links;
}
