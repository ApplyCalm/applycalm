// A workspace folder of its own for one test, gone with the test also when its set-up or its stop
// failed.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { getTestContext } from "node:test";
import { fileURLToPath } from "node:url";

export const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "runs");
/** The folders of each test, and whether they are gone, as Bun does not tell that a test is over. */
const foldersOf = new WeakMap<object, { readonly folders: string[]; gone: boolean }>();

/** Removes each of `folders`, also after one that stayed, and then fails with every error. */
function removesAll(folders: readonly string[]): void {
  const errors = folders.flatMap((folder) => {
    try {
      rmSync(folder, { recursive: true, force: true });
      return [];
    } catch (error) {
      return [error];
    }
  });
  if (errors.length > 0) throw new AggregateError(errors, errors.map(String).join("\n"));
}

export function testFolder(name: string): string {
  const at = getTestContext();
  const known = at === undefined ? undefined : foldersOf.get(at);
  if (at === undefined || !("after" in at) || at.signal.aborted || known?.gone)
    throw new Error("No test is at work");
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, `${name}-`));
  if (known !== undefined) known.folders.push(folder);
  else {
    const held = { folders: [folder], gone: false };
    foldersOf.set(at, held);
    // Node leaves out every later hook of a test once one of them fails, so they all share one.
    at.after(() => {
      held.gone = true;
      removesAll(held.folders);
    });
  }
  return folder;
}
