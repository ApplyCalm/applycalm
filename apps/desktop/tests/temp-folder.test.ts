// A test's folder in the computer's temp folder goes with the test (AGENTS.md, rule 1).
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { tempFolder } from "./temp-folder.ts";

// The first hook of the file runs before any other at its end, so a folder that waited for that end
// is still there, as the file's own is.
const made: string[] = [];
after(() => {
  assert.deepEqual(made.filter(existsSync), []);
  assert.ok(existsSync(whole));
});
const whole = tempFolder("whole-file");
// Hooks run in the order they were made, so this one comes after the folder's own.
after(() => assert.equal(existsSync(whole), false));

/** A folder of the test that asks, with a file in it. */
function filled(name: string): string {
  const folder = tempFolder(name);
  writeFileSync(join(folder, "settings.json"), "{}");
  made.push(folder);
  return folder;
}

void test("a test gets a folder of its own each time it asks, which goes with it", () => {
  const [one, other] = [filled("one-test"), filled("one-test")];
  assert.notEqual(one, other);
  for (const folder of [one, other])
    assert.ok(folder.startsWith(join(tmpdir(), "applycalm-one-test-")), folder);
});

void test("a folder a test takes after a wait goes with that test too", async () => {
  await Promise.resolve();
  const folder = filled("after-wait");
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.ok(existsSync(folder), "its test still runs");
});
