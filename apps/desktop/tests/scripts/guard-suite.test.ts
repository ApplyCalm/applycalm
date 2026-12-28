import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { formSuites } from "../../scripts/guard-suite.ts";

const suites = formSuites(fileURLToPath(new URL("../e2e", import.meta.url)));

void test("the guard release suite holds the test files that open the local forms, and no other", () => {
  for (const name of ["fill", "held", "own-form", "board-form", "public-web", "turn-person"])
    assert.ok(suites.includes(`${name}.e2e.ts`), name);
  for (const name of ["settings", "measured", "profile"])
    assert.ok(!suites.includes(`${name}.e2e.ts`), name);
});

void test("a folder with no such file fails, so a release never passes on an empty suite", () => {
  assert.throws(() => formSuites(import.meta.dirname), /holds no test of the forms/);
});
