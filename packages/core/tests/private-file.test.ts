// Personal-data files stay readable only by the person (0600 on Unix, Next 66 / Next 71).
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  ensurePrivateFile,
  removeFilesSync,
  restrictExistingFiles,
  writePrivateFile,
  writePrivateFileSync,
} from "../src/private-file.ts";
import { keptMode } from "./kept-mode.ts";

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
    assert.equal(modeOf(fresh), keptMode(0o600));

    const open = join(folder, "open.json");
    writeFileSync(open, "old");
    chmodSync(open, 0o644);
    await writePrivateFile(open, "updated", { flush: true });
    assert.equal(readFileSync(open, "utf8"), "updated");
    assert.equal(modeOf(open), keptMode(0o600));
  }));

void test("writePrivateFileSync writes a new file as 0600 under an open umask and tightens existing files", () =>
  withOpenUmask(() => {
    const fresh = join(folder, "fresh.png");
    writePrivateFileSync(fresh, new Uint8Array([1, 2]));
    assert.deepEqual([...readFileSync(fresh)], [1, 2]);
    assert.equal(modeOf(fresh), keptMode(0o600));

    const open = join(folder, "open.png");
    writeFileSync(open, "old");
    chmodSync(open, 0o644);
    writePrivateFileSync(open, new Uint8Array([3]));
    assert.deepEqual([...readFileSync(open)], [3]);
    assert.equal(modeOf(open), keptMode(0o600));
    return Promise.resolve();
  }));

void test("ensurePrivateFile creates missing files as 0600 and tightens existing ones without truncating", () =>
  withOpenUmask(async () => {
    const created = join(folder, "created.db");
    await ensurePrivateFile(created);
    assert.equal(modeOf(created), keptMode(0o600));

    const existing = join(folder, "kept.db");
    writeFileSync(existing, "keep-me");
    chmodSync(existing, 0o644);
    await ensurePrivateFile(existing);
    assert.equal(modeOf(existing), keptMode(0o600));
    assert.equal(readFileSync(existing, "utf8"), "keep-me");
  }));

void test("restrictExistingFiles tightens present files, ignores ENOENT and rethrows other errors", async () => {
  const existing = join(folder, "existing.db");
  writeFileSync(existing, "db");
  chmodSync(existing, 0o644);
  await restrictExistingFiles([existing, join(folder, "missing.db-wal")]);
  assert.equal(modeOf(existing), keptMode(0o600));

  await assert.rejects(restrictExistingFiles([join(existing, "child")]), { code: "ENOTDIR" });
});

void test("removeFilesSync tries every file and throws when one is left", () => {
  // rm refuses a folder without recursive, as it would a file the person may not delete.
  const refused = join(folder, "1.png");
  mkdirSync(refused);
  const removable = join(folder, "2.png");
  writeFileSync(removable, "picture");
  assert.throws(
    () => removeFilesSync([refused, join(folder, "missing.png"), removable]),
    (error: unknown) => {
      assert.ok(error instanceof AggregateError);
      assert.equal(error.errors.length, 1);
      const cause: unknown = error.errors[0];
      assert.ok(cause instanceof Error && "path" in cause && "code" in cause);
      assert.equal(cause.path, refused);
      assert.equal(cause.code, "ERR_FS_EISDIR");
      return true;
    },
  );
  assert.equal(existsSync(removable), false);
  assert.equal(existsSync(refused), true);
});
