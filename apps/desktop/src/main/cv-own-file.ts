// The person's own file of a CV, on the CVs page (ARCHITECTURE §6.1, §7): adding it to a CV saved
// without one, showing it in its folder, and removing it with its CV. The page names a CV alone,
// never a path.
import { basename } from "node:path";
import {
  heldPath,
  keepOriginal,
  listOriginals,
  sweepOriginals,
  withOriginals,
} from "@applycalm/core/cv-originals";
import { removeCv } from "@applycalm/core/remove-cv";
import type { OwnFileAdded } from "../shared/cvs.ts";
import { type Chosen, readChosen } from "./cv-chosen.ts";
import { kindOf, readDocument } from "./cv-files.ts";
import { isFileError } from "./file-errors.ts";
import { cvFileSteps } from "./one-at-a-time.ts";
import type { Workspace } from "./workspace.ts";

/** The workspace's database and its folder, which holds each CV's own file. */
interface Place {
  readonly workspace: Workspace;
  readonly folder: string;
}

/**
 * Keeps the file at `path` as CV `cv`'s own, which then goes to employers. It takes what an import
 * takes, and a scan too, as nothing here needs its text.
 */
export async function attachOwnFile(
  { workspace, folder }: Place,
  cv: number,
  path: string,
): Promise<OwnFileAdded> {
  let chosen: Chosen;
  try {
    chosen = await readChosen(path);
  } catch (error) {
    if (!isFileError(error)) throw error;
    return "unopened";
  }
  if (!("bytes" in chosen)) return "tooBig";
  const { bytes } = chosen;
  const kind = kindOf(bytes);
  if (kind === undefined) return "notCv";
  const { state } = await readDocument(kind, bytes);
  if (state === "unopened") return "unopened";
  const given = { name: basename(path), kind, bytes, hasText: state === "read" };
  await cvFileSteps.inTurn(() => workspace(withOriginals(folder, keepOriginal(folder, cv, given))));
  return "added";
}

/** Shows CV `cv`'s own file in the system's file manager, once it is still the one they gave. */
export async function showOwnFile(
  { workspace, folder }: Place,
  cv: number,
  reveal: (path: string) => void,
): Promise<void> {
  const original = (await workspace(listOriginals(folder))).get(cv);
  const path = original && heldPath(folder, original);
  if (path === undefined) throw new Error(`CV ${cv} has no file of its own.`);
  reveal(path);
}

/**
 * Runs `removing`, which may delete a CV's row, then deletes the file of each CV that has none, in
 * one step for an export. A file that stays is reported, and the next start takes it.
 */
export const removeWithFiles = async <T>(
  { workspace, folder }: Place,
  removing: () => Promise<T>,
  failed: (error: unknown) => void,
): Promise<T> =>
  cvFileSteps.inTurn(async () => {
    const removed = await removing();
    await workspace(sweepOriginals(folder)).catch(failed);
    return removed;
  });

/** Removes CV `cv` with its own file. */
export const removeCvAndFile = async (
  place: Place,
  cv: number,
  failed: (error: unknown) => void,
): Promise<void> => removeWithFiles(place, () => place.workspace(removeCv(cv)), failed);
