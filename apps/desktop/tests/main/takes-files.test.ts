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
