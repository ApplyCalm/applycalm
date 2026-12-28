// The folders tests make in the computer's temp folder, for data that must stand outside the
// repository.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";

/**
 * A new folder named after `name`. It is removed as the test that asks for it ends, or once the
 * file's tests have when no test runs yet.
 */
export function tempFolder(name: string): string {
  const folder = mkdtempSync(join(tmpdir(), `applycalm-${name}-`));
  after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 3 }));
  return folder;
}
