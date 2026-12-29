// The types of file a form's file fields take, which Playwright's tree leaves out. A field that
// limits them says so on a line under it, as a link says its address (ARCHITECTURE §4.2).
import { extname } from "node:path";
import type { ElementHandle, Page } from "playwright-core";
import { elementLinesOf } from "./elements.ts";
import { opened } from "./labelled-tree.ts";
import { BATCH, type Lookup, withElement } from "./links.ts";

const LIMITED = 'input[type="file" i][accept]';
// The endings and the kinds of file `accept` may list. Any other words are the page's own, also
// when they are joined into the shape of a kind.
const ENDING = /^\.[a-z0-9]{1,10}$/;
const ANY = /^(?:application|audio|image|text|video)\/\*$/;
const PICTURE = /^image\/(?:avif|bmp|gif|heic|heif|jpe?g|png|svg\+xml|tiff|webp)$/;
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

/**
 * The types `accept` names, or "" when it names none, or any the read cannot give. A part of the
 * list would read as all of it, and the agent would keep back a file the field takes.
 */
export function typesIn(accept: string | null): string {
  const words = (accept ?? "").toLowerCase().split(",");
  const types = [...new Set(words.map((type) => type.trim()).filter((type) => type !== ""))];
  return types.length <= TYPES_MAX && types.every(isType) ? types.join(", ") : "";
}

const PDF = ["application/pdf", "application/x-pdf"];
const JPEG = ["image/jpeg", "image/jpg"];
const TIFF = ["image/tiff"];
const HTML = ["text/html"];
// The kinds of file that end in each of these, as a field may name a file by either.
const KINDS = new Map([
  [".pdf", PDF],
  [".doc", ["application/msword"]],
  [".docx", ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"]],
  [".odt", ["application/vnd.oasis.opendocument.text"]],
  [".rtf", ["application/rtf", "text/rtf"]],
  [".txt", ["text/plain"]],
  [".md", ["text/markdown"]],
  [".htm", HTML],
  [".html", HTML],
  [".zip", ["application/zip"]],
  [".avif", ["image/avif"]],
  [".bmp", ["image/bmp"]],
  [".gif", ["image/gif"]],
  [".heic", ["image/heic"]],
  [".heif", ["image/heif"]],
  [".jpg", JPEG],
  [".jpeg", JPEG],
  [".png", ["image/png"]],
  [".svg", ["image/svg+xml"]],
  [".tif", TIFF],
  [".tiff", TIFF],
  [".webp", ["image/webp"]],
]);

/**
 * The types a field with `accept` takes when the file at `path` is of none of them, or "" when it is
 * of one or nothing tells. The dialog a person picks in would not offer that file.
 */
export function typesRefusing(accept: string | null, path: string): string {
  const types = typesIn(accept);
  const ending = extname(path).toLowerCase();
  const kinds = KINDS.get(ending);
  const takes = (type: string): boolean => {
    if (type === ending) return true;
    // Two endings may name one kind, as .jpg and .jpeg do.
    if (type.startsWith(".")) return kinds !== undefined && KINDS.get(type) === kinds;
    // The page decides on a file whose kind ApplyCalm does not know.
    if (kinds === undefined) return ending !== "";
    return kinds.some((kind) => kind === type || `${kind.split("/")[0]}/*` === type);
  };
  return types.split(", ").some(takes) ? "" : types;
}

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

/** The types each element of `refs` takes, less those that take any or went since the read. */
export async function typesByRef(
  refs: readonly string[],
  lookUp: (ref: string) => Promise<Lookup<string>>,
): Promise<ReadonlyMap<string, string>> {
  const types = new Map<string, string>();
  for (let start = 0; start < refs.length; start += BATCH) {
    const batch = refs.slice(start, start + BATCH);
    const found = await Promise.all(batch.map(async (ref) => ({ ref, seen: await lookUp(ref) })));
    for (const { ref, seen } of found) if (!seen.gone && seen.value) types.set(ref, seen.value);
  }
  return types;
}

/**
 * `tree`, read from `tab`, with the types each file field takes when the page limits them.
 * Playwright shows a file field as a button.
 */
export async function withFileTypes(tab: Page, tree: string): Promise<string> {
  const limited = await Promise.all(tab.frames().map((frame) => frame.locator(LIMITED).count()));
  if (limited.every((count) => count === 0)) return tree;
  const refs = elementLinesOf(tree).flatMap(({ ref, seen }) =>
    ref !== undefined && seen.role === "button" ? [ref] : [],
  );
  return withTypes(tree, await typesByRef(refs, (ref) => withElement(tab, ref, takenBy)));
}
