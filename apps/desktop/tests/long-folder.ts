import { mkdirSync } from "node:fs";
import { join } from "node:path";

/** Makes a folder in `parent` whose path is so long that a file's path in it passes the limit. */
export function longFolder(parent: string): string {
  const limit = process.platform === "darwin" ? 1024 : 4096;
  // The limit counts bytes, and a temporary folder's name may hold characters of several.
  let folder = parent;
  while (Buffer.byteLength(folder) < limit - 20) {
    const room = limit - 21 - Buffer.byteLength(folder);
    folder = join(folder, "f".repeat(Math.max(1, Math.min(200, room))));
    mkdirSync(folder);
  }
  return folder;
}
