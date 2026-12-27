import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { test } from "node:test";
import { copyGuard, mutantsOf, mutate, passes } from "../mutate-guard.ts";

const changes = (text: string) => mutantsOf(text).map((mutant) => mutate(text, mutant));

void test("each operator, truth and number is changed on its own", () => {
  assert.deepEqual(changes("a === b && !c;"), [
    "a !== b && !c;",
    "a === b || !c;",
    "a === b && c;",
  ]);
  assert.deepEqual(changes("x.some(y) || true;"), [
    "x.every(y) || true;",
    "x.some(y) && true;",
    "x.some(y) || false;",
  ]);
  assert.deepEqual(changes("n >= 40;"), ["n > 40;", "n >= 41;"]);
});

void test("words, patterns, comments and types are left as they are", () => {
  const text = [
    "// a === b",
    'const words = ["a && b", `1 < 2`];',
    "const pattern = /a||b!c[/]1/u;",
    "type Kind = 1 | 2;",
    "export interface Shape {",
    "  readonly on: true;",
    "}",
    "const arrow = (a: string): boolean => a.length;",
  ].join("\n");
  assert.deepEqual(mutantsOf(text), []);
});

void test("the copy holds what the guard and its tests use from outside its folder", async () => {
  const root = copyGuard();
  try {
    assert.ok(await passes(root, ["packages/browser-engine/tests/guard/known-in-full.test.ts"]));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
