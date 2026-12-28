// A test's folder in the computer's temp folder goes with the test (AGENTS.md, rule 1).
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { test } from "node:test";
import { tempFolder } from "./temp-folder.ts";

const whole = tempFolder("whole-file");
const made: string[] = [];

void test("a test gets a folder of its own each time it asks", () => {
  made.push(tempFolder("one-test"), tempFolder("one-test"));
  assert.notEqual(made[0], made[1]);
  for (const folder of made) {
    assert.ok(folder.startsWith(join(tmpdir(), "applycalm-one-test-")), folder);
    assert.equal(folder.split(sep).length, join(tmpdir(), "x").split(sep).length);
    writeFileSync(join(folder, "settings.json"), "{}");
  }
});

void test("its folders are gone once it ended, with what they held, and the file's own is there", () => {
  assert.equal(made.length, 2);
  assert.deepEqual(made.filter(existsSync), []);
  assert.ok(existsSync(whole));
});
