import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { removeCheck, takesFiles } from "../../src/main/takes-files.ts";
import { longFolder } from "../long-folder.ts";

void test("a folder that takes a new file says so, and keeps no file from the check", async () => {
  const folder = mkdtempSync(join(tmpdir(), "takes-files-"));
  try {
    assert.equal(await takesFiles(folder), true);
    assert.deepEqual(readdirSync(folder), []);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

void test("a folder that refuses a new file says so", async () => {
  const parent = mkdtempSync(join(tmpdir(), "takes-files-"));
  const folder = join(parent, "codex");
  mkdirSync(folder, { mode: 0o500 });
  try {
    assert.equal(await takesFiles(folder), false);
    assert.equal(await takesFiles(join(parent, "gone")), false);
  } finally {
    chmodSync(folder, 0o700);
    rmSync(parent, { recursive: true });
  }
});

void test("a failure that says nothing of the folder's rules rises", async () => {
  const parent = mkdtempSync(join(tmpdir(), "takes-files-"));
  try {
    await assert.rejects(takesFiles(longFolder(parent)), { code: "ENAMETOOLONG" });
  } finally {
    rmSync(parent, { recursive: true });
  }
});

void test("the check removes only a file, so a folder put in its place keeps what it holds", async () => {
  const parent = mkdtempSync(join(tmpdir(), "takes-files-"));
  const inPlace = join(parent, "in-place");
  mkdirSync(inPlace);
  writeFileSync(join(inPlace, "kept"), "");
  try {
    // A Mac refuses to unlink a folder, and Linux says it is one.
    const ended = await removeCheck(inPlace, 0).then(String, (error: unknown) => String(error));
    assert.match(ended, /^false$|EISDIR/u);
    assert.deepEqual(readdirSync(inPlace), ["kept"]);
  } finally {
    rmSync(parent, { recursive: true });
  }
});
