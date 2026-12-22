import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { formSuites, partOf } from "../../scripts/guard-suite.ts";

const suites = formSuites(fileURLToPath(new URL("../e2e", import.meta.url)));

void test("the guard release suite holds the test files that open the local forms, and no other", () => {
  for (const name of ["fill", "held", "own-form", "board-form", "public-web", "turn-person"])
    assert.ok(suites.includes(`${name}.e2e.ts`), name);
  for (const name of ["settings", "measured", "profile"])
    assert.ok(!suites.includes(`${name}.e2e.ts`), name);
});

void test("the parts together run each file once", () => {
  const parts = ["1/4", "2/4", "3/4", "4/4"].flatMap((part) => partOf(suites, part));
  assert.deepEqual(parts.toSorted(), suites.toSorted());
});

void test("a part that would run nothing fails, so a release never passes on an empty suite", () => {
  for (const part of ["0/4", "5/4", "1", "", "1/0"])
    assert.throws(() => partOf(suites, part), /part/, part);
  assert.throws(() => partOf([], "1/1"), /no test file/);
});
