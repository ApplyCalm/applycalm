import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { takesFiles } from "../../src/main/takes-files.ts";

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
  // A folder path so long that the check file's own path passes the system's limit.
  const limit = process.platform === "darwin" ? 1024 : 4096;
  let folder = parent;
  while (folder.length < limit - 20) {
    folder = join(folder, "f".repeat(Math.max(1, Math.min(200, limit - 21 - folder.length))));
    mkdirSync(folder);
  }
  try {
    await assert.rejects(takesFiles(folder), { code: "ENAMETOOLONG" });
  } finally {
    rmSync(parent, { recursive: true });
  }
});
