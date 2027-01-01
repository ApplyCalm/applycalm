import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { testFolder } from "./test-folder.ts";

let folder = "";
let other = "";

void test("a test has a folder of its own while it runs", () => {
  folder = testFolder("own");
  writeFileSync(join(folder, "kept"), "");
  other = testFolder("own");
  assert.notEqual(other, folder);
  assert.ok(existsSync(other));
  assert.ok(existsSync(folder));
});

void test("which is gone with all it holds before the next test begins", () => {
  assert.notEqual(folder, "");
  assert.equal(existsSync(folder), false);
  assert.notEqual(other, "");
  assert.equal(existsSync(other), false);
});
