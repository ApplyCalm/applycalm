import assert from "node:assert/strict";
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { importsOf } from "../check-changed.ts";
import { GUARD } from "../guard-coverage.ts";
import { copyGuard, mutantsOf, mutate, TESTS } from "../mutate-guard.ts";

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

void test("the copy holds what the guard and its tests use from outside its folder", () => {
  const root = copyGuard();
  try {
    const files = [GUARD, TESTS].flatMap((folder) =>
      readdirSync(join(root, folder), { recursive: true, encoding: "utf8" })
        .filter((name) => name.endsWith(".ts"))
        .map((name) => join(folder, name)),
    );
    // It throws at the first import the copy lacks.
    const imports = importsOf(root, files);
    const used = imports.get(join(TESTS, "mentions.test.ts")) ?? [];
    assert.ok(used.includes("packages/browser-engine/tests/read-lines.ts"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
