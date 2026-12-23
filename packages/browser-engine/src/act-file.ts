// Finds the file an upload names in the application's folder before the guard judges it
// (ARCHITECTURE §4.5).
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, join, normalize, sep } from "node:path";
import type { Act } from "./guard/act.ts";

const isMissing = (cause: unknown) =>
  cause instanceof Error &&
  "code" in cause &&
  (cause.code === "ENOENT" || cause.code === "ENOTDIR");

/** The file's real path, every link followed, or nothing when it is not a regular file. */
async function realFile(path: string): Promise<string | undefined> {
  try {
    const real = await realpath(path);
    return (await stat(real)).isFile() ? real : undefined;
  } catch (cause) {
    if (isMissing(cause)) return undefined;
    throw cause;
  }
}

/** The act, with the real path of the file an upload names, and the folder's real path. */
interface Resolved {
  readonly act: Act;
  readonly folder: string;
}

type Unresolved = { readonly refused: "not_a_file" | "outside_application_folder" };

/** `act` with its file's real path, or why an upload names no file of the folder. */
export async function resolveFile(act: Act, folder: string): Promise<Resolved | Unresolved> {
  if (act.kind !== "upload") return { act, folder };
  // The agent names a file by its path in the folder, so no path of the person's home reaches the
  // provider, as the owner chose on 2026-12-02. A path out of it is refused before the disk is
  // asked, so no answer tells whether a file there exists. The guard asks where a link leads.
  const named = normalize(act.path);
  if (isAbsolute(named) || named.split(sep)[0] === "..")
    return { refused: "outside_application_folder" };
  const file = await realFile(join(folder, named));
  if (file === undefined) return { refused: "not_a_file" };
  return { act: { ...act, path: file }, folder: await realpath(folder) };
}
