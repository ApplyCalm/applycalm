// The person's own file of a CV, on the CVs page (ARCHITECTURE §6.1, §7): adding it to a CV saved
// without one, showing it in its folder, and removing it with its CV. The page names a CV alone,
// never a path.
import { basename } from "node:path";
import {
  type GivenCvFile,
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
import type { Workspace } from "./workspace.ts";

/** The workspace's database and its folder, which holds each CV's own file. */
interface Place {
  readonly workspace: Workspace;
  readonly folder: string;
}

/**
 * The file a person calls `name` as a CV keeps it, or why it is turned away. It takes what an import
 * takes, and a scan too, as nothing here needs its text.
 */
export async function readGiven(
  name: string,
  bytes: Uint8Array,
): Promise<GivenCvFile | "notCv" | "unopened"> {
  const kind = kindOf(bytes);
  if (kind === undefined) return "notCv";
  const { state } = await readDocument(kind, bytes);
  return state === "unopened" ? state : { name, kind, bytes, hasText: state === "read" };
}

/** Keeps the file at `path` as CV `cv`'s own, which then goes to employers. */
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
  const given = await readGiven(basename(path), chosen.bytes);
  if (typeof given === "string") return given;
  await workspace(withOriginals(folder, keepOriginal(folder, cv, given)));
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

/** Removes CV `cv`, then its own file. A file that stays is reported, and the next start takes it. */
export async function removeCvAndFile(
  { workspace, folder }: Place,
  cv: number,
  failed: (error: unknown) => void,
): Promise<void> {
  await workspace(removeCv(cv));
  await workspace(sweepOriginals(folder)).catch(failed);
}
