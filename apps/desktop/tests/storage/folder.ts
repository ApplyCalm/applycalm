// The folder of one storage test file, in the build output that git ignores (AGENTS.md, rule 1).
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { after } from "node:test";
import { fileURLToPath } from "node:url";

const storage = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "storage-tests");

/**
 * A new folder for the databases of the test file `name`, removed once the file's tests end. Each
 * file has its own, since the files run at once.
 */
export function testFolder(name: string): string {
  mkdirSync(storage, { recursive: true });
  const folder = mkdtempSync(join(storage, `${name}-`));
  after(() => {
    rmSync(folder, { recursive: true, force: true });
  });
  return folder;
}
