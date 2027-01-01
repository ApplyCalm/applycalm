// Personal-data files stay readable only by the person (0600 on Unix, Next 66 / Next 71).
import assert from "node:assert/strict";
import fs, {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  ensurePrivateFile,
  removeFilesSync,
  removeTreeSync,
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

  // Windows calls a file below a file missing, so there a name no system takes is the other error.
  const [refused, code] =
    process.platform === "win32"
      ? ["a\0b", "ERR_INVALID_ARG_VALUE"]
      : [join(existing, "child"), "ENOTDIR"];
  await assert.rejects(restrictExistingFiles([refused]), { code });
});

void test("removeFilesSync tries every file and throws when one is left", () => {
  // rm refuses a folder without recursive, as it would a file the person may not delete.
  const refused = join(folder, "1.png");
  mkdirSync(refused);
  const removable = join(folder, "2.png");
  writeFileSync(removable, "picture");
  assert.throws(
    () => removeFilesSync([refused, join(folder, "missing.png"), removable]),
    (error) => {
      assert.ok(error instanceof AggregateError);
      const [cause, ...others]: unknown[] = error.errors;
      assert.ok(cause instanceof Error && "path" in cause);
      assert.deepEqual([cause.path, others], [refused, []]);
      return true;
    },
  );
  assert.equal(existsSync(removable), false);
  assert.equal(existsSync(refused), true);
});

/** A folder that holds a link to another one, and is one itself. Windows makes junctions of these. */
function linked(name: string) {
  const [theirs, own] = [join(folder, name, "theirs"), join(folder, name, "own")];
  for (const made of [theirs, join(own, "deep")]) mkdirSync(made, { recursive: true });
  writeFileSync(join(theirs, "a.md"), "theirs");
  writeFileSync(join(own, "deep", "b.md"), "own");
  symlinkSync(theirs, join(own, "deep", "link"), "junction");
  symlinkSync(theirs, `${own}-link`, "junction");
  return { theirs, trees: [own, `${own}-link`] };
}

void test("a folder goes with all in it, and what a link leads to stays", async () => {
  const { theirs, trees } = linked("sync");
  for (const tree of [...trees, join(folder, "never-there")]) {
    removeTreeSync(tree);
    assert.equal(existsSync(tree), false, tree);
  }
  assert.deepEqual(readdirSync(theirs), ["a.md"]);
});

// The app removes the folders of a turn with it, which hold links to the person's own. Node's rmSync
// deletes what such a link leads to on Windows, and a newer Electron could bring rm the same.
void test("Node's own rm leaves what a link leads to, as the app counts on", async () => {
  const { theirs, trees } = linked("async");
  for (const [at, tree] of trees.entries()) {
    await rm(tree, { recursive: true, force: true, ...(at === 0 ? {} : { maxRetries: 3 }) });
    assert.equal(existsSync(tree), false, tree);
  }
  assert.deepEqual(readdirSync(theirs), ["a.md"]);
});

void test("a file another program takes away meanwhile stops no removal", (context) => {
  const tree = join(folder, "meanwhile");
  mkdirSync(tree);
  writeFileSync(join(tree, "a.md"), "own");
  const found = [...readdirSync(tree), "gone.md"];
  context.mock.method(fs, "readdirSync", () => found);
  syncBuiltinESMExports();
  try {
    removeTreeSync(tree);
  } finally {
    context.mock.restoreAll();
    syncBuiltinESMExports();
  }
  assert.equal(existsSync(tree), false);
});
