// Personal-data files stay readable only by the person (0600 on Unix, Next 66 / Next 71).
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { PRIVATE_FILE_MODE, restrictExistingFiles, writePrivateFile } from "../src/private-file.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-private-file-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const modeOf = (path: string) => statSync(path).mode & 0o777;

async function withOpenUmask(body: () => Promise<void>): Promise<void> {
  const previous = process.umask(0o022);
  try {
    await body();
  } finally {
    process.umask(previous);
  }
}

void test("writePrivateFile writes a new file as 0600 under an open umask and tightens existing files", () =>
  withOpenUmask(async () => {
    const fresh = join(folder, "fresh.json");
    await writePrivateFile(fresh, '{"ok":true}\n');
    assert.equal(readFileSync(fresh, "utf8"), '{"ok":true}\n');
    assert.equal(modeOf(fresh), PRIVATE_FILE_MODE);

    const open = join(folder, "open.json");
    writeFileSync(open, "old");
    chmodSync(open, 0o644);
    await writePrivateFile(open, "updated", { flush: true });
    assert.equal(readFileSync(open, "utf8"), "updated");
    assert.equal(modeOf(open), PRIVATE_FILE_MODE);
  }));

void test("restrictExistingFiles tightens present files and ignores only missing ones", async () => {
  const existing = join(folder, "existing.db");
  writeFileSync(existing, "db");
  chmodSync(existing, 0o644);
  await restrictExistingFiles([existing, join(folder, "missing.db-wal")]);
  assert.equal(modeOf(existing), PRIVATE_FILE_MODE);
});
