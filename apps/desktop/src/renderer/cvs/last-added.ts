// What the last import saved, for the note over the first CV it made. The page's address names
// that CV alone, so the rest waits here, in the page's memory.
import type { CvItem } from "./view.ts";

interface SavedImport {
  /** The CVs it made, the first of which the note stands over. */
  readonly cvs: readonly number[];
  /** The files no CV was made from, by name. */
  readonly leftOut: readonly string[];
  /** A phone saved it. */
  readonly phone?: true;
}

export interface Added extends Pick<SavedImport, "leftOut" | "phone"> {
  readonly names: readonly string[];
}

let last: SavedImport | undefined;

export const lastAdded = (): SavedImport | undefined => last;

export function keepAdded({ cvs, leftOut, phone }: SavedImport): void {
  last = { cvs, leftOut, ...(phone && { phone }) };
}

/**
 * What the note over the CV `open` names, or undefined once that CV is gone. After the page loads
 * anew it knows of that CV alone.
 */
export function addedOn(
  cvs: readonly Pick<CvItem, "id" | "name">[],
  open: string,
  saved: SavedImport | undefined,
): Added | undefined {
  if (!cvs.some(({ id }) => id === open)) return undefined;
  const known = saved?.cvs.some((id) => String(id) === open) ? saved : undefined;
  const ids = known?.cvs.map(String) ?? [open];
  const names = ids.flatMap((id) => cvs.filter((cv) => cv.id === id).map((cv) => cv.name));
  return { names, leftOut: known?.leftOut ?? [], ...(known?.phone && { phone: true }) };
}
