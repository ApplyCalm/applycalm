import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { assertNoErrorsLogged, assertNoShaderData, freshFolder } from "./app.ts";

void test("reusing a folder name leaves the first test's error log in place", () => {
  const first = freshFolder("kept-evidence");
  writeFileSync(join(first, "errors.log"), "");
  const second = freshFolder("kept-evidence");
  assert.deepEqual(readdirSync(second), []);
  assert.ok(existsSync(join(first, "errors.log")));
  const third = freshFolder("kept-evidence");
  assert.equal(new Set([first, second, third]).size, 3);
});

void test("empty shader files are allowed but a populated Ganesh cache fails the check", () => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-shaders-"));
  after(() => rmSync(root, { recursive: true, force: true }));
  const cache = join(root, "GrShaderCache");
  mkdirSync(cache);
  const file = join(cache, "data_1");
  writeFileSync(file, "");
  assertNoShaderData(root);
  writeFileSync(file, "shader");
  assert.throws(() => assertNoShaderData(root), /data_1/);
});

// The app goes on after an error nothing caught (ARCHITECTURE §9), so a test sees it in the log.
void test("an app whose main process logged an error fails its test, with the log in the message", () => {
  const userData = mkdtempSync(join(tmpdir(), "applycalm-logged-"));
  after(() => rmSync(userData, { recursive: true, force: true }));
  assert.doesNotThrow(() => assertNoErrorsLogged(userData));
  mkdirSync(join(userData, "logs"));
  writeFileSync(join(userData, "logs", "errors.log"), "2026-12-04T11:14:03.120Z start\nError: x\n");
  assert.throws(() => assertNoErrorsLogged(userData), /Error: x/);
});
