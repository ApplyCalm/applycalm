// The links of a read, each with the address it points to, by which the guard opens a link
// (ARCHITECTURE §4.4, layer 1). ApplyCalm loads a link's address and never clicks it.
import { type ElementHandle, errors, type Page } from "playwright-core";

// A link's own line in Playwright's tree. Its name is quoted before its ref, and text on a page
// cannot start a line of its own.
const LINK_LINE = /^ *- link\b.*\[ref=([a-z0-9]+)\]/;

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
  let element: ElementHandle;
  try {
    element = await tab.locator(`aria-ref=${ref}`).elementHandle({ timeout: LOOKUP_MS });
  } catch (cause) {
    if (cause instanceof errors.TimeoutError) return { gone: true };
    throw cause;
  }
  try {
    return { gone: false, value: await use(element) };
  } finally {
    await element.dispose();
  }
}

/**
 * The address a link points to, against the address of the frame that holds it, or nothing for a
 * link with none. A page's <base> element is not read, so its links resolve against the frame.
 */
async function addressOf(link: ElementHandle): Promise<string | undefined> {
  const href = await link.getAttribute("href");
  const frame = await link.ownerFrame();
  if (href === null || frame === null || !URL.canParse(href, frame.url())) return undefined;
  return new URL(href, frame.url()).href;
}

/** Each link of `tree` with its address, or nothing when one of them went while it was read. */
export async function linksOf(
  tab: Page,
  tree: string,
): Promise<ReadonlyMap<string, string> | undefined> {
  const found = await Promise.all(
    linkRefsOf(tree).map(async (ref) => [ref, await withElement(tab, ref, addressOf)] as const),
  );
  const links = new Map<string, string>();
  for (const [ref, lookup] of found) {
    if (lookup.gone) return undefined;
    if (lookup.value !== undefined) links.set(ref, lookup.value);
  }
  return links;
}
