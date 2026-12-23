// The types of file a form's file fields take, which Playwright's tree leaves out. A field that
// limits them says so on a line under it, as a link says its address (ARCHITECTURE §4.2).
import type { ElementHandle, Page } from "playwright-core";
import { elementLinesOf } from "./elements.ts";
import { opened } from "./labelled-tree.ts";
import { BATCH, withElement } from "./links.ts";

const LIMITED = 'input[type="file" i][accept]';
// The endings and the kinds of file `accept` may list. Any other words are the page's own, also
// when they are joined into the shape of a kind.
const ENDING = /^\.[a-z0-9]{1,10}$/;
const ANY = /^(?:application|audio|image|text|video)\/\*$/;
const PICTURE = /^image\/(?:gif|heic|heif|jpe?g|png|svg\+xml|tiff|webp)$/;
const DOCUMENTS = new Set([
  "application/msword",
  "application/pdf",
  "application/rtf",
  "application/vnd.oasis.opendocument.text",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/x-pdf",
  "application/zip",
  "text/html",
  "text/markdown",
  "text/plain",
  "text/rtf",
]);
const TYPES_MAX = 20;

const isType = (word: string) =>
  ENDING.test(word) || ANY.test(word) || PICTURE.test(word) || DOCUMENTS.has(word);

/** The types `accept` names, or "" when it names none. */
export const typesIn = (accept: string | null): string =>
  (accept ?? "")
    .toLowerCase()
    .split(",")
    .map((type) => type.trim())
    .filter(isType)
    .slice(0, TYPES_MAX)
    .join(", ");

/** `tree` with the types of each file field of `types`, by its ref, on a line under it. */
export function withTypes(tree: string, types: ReadonlyMap<string, string>): string {
  const fields = new Map(
    elementLinesOf(tree).flatMap(({ index, depth, ref }) => {
      const taken = types.get(ref ?? "");
      return taken === undefined ? [] : [[index, { depth, taken }] as const];
    }),
  );
  const lines = tree.split("\n").flatMap((line, index) => {
    const field = fields.get(index);
    if (field === undefined) return [line];
    const { head, words } = opened(line, field.depth);
    return [head, `${" ".repeat(field.depth + 2)}- /accept: ${field.taken}`, ...words];
  });
  return lines.join("\n");
}

const takenBy = async (element: ElementHandle): Promise<string> => {
  const type = await element.getAttribute("type");
  return type?.toLowerCase() === "file" ? typesIn(await element.getAttribute("accept")) : "";
};

/**
 * `tree`, read from `tab`, with the types each file field takes when the page limits them, or
 * nothing when an element went while it was read. Playwright shows a file field as a button.
 */
export async function withFileTypes(tab: Page, tree: string): Promise<string | undefined> {
  const limited = await Promise.all(tab.frames().map((frame) => frame.locator(LIMITED).count()));
  if (limited.every((count) => count === 0)) return tree;
  const refs = elementLinesOf(tree).flatMap(({ ref, seen }) =>
    ref !== undefined && seen.role === "button" ? [ref] : [],
  );
  const types = new Map<string, string>();
  for (let start = 0; start < refs.length; start += BATCH) {
    const batch = refs.slice(start, start + BATCH);
    const found = await Promise.all(batch.map((ref) => withElement(tab, ref, takenBy)));
    for (const [index, lookup] of found.entries()) {
      if (lookup.gone) return undefined;
      if (lookup.value !== "") types.set(batch[index] ?? "", lookup.value);
    }
  }
  return withTypes(tree, types);
}
