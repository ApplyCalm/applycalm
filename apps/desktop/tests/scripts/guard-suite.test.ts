import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { formSuites } from "../../scripts/guard-suite.ts";

const suites = formSuites(fileURLToPath(new URL("../e2e", import.meta.url)));

void test("the guard release suite holds the test files that open the local forms, and no other", () => {
  for (const name of ["fill", "held", "own-form", "board-form", "public-web", "turn-person"])
    assert.ok(suites.includes(`${name}.e2e.ts`), name);
  // These open the forms through a file of steps they share.
  for (const name of ["approvals", "composer-pictures", "find-again", "find-pages", "phone-find"])
    assert.ok(suites.includes(`${name}.e2e.ts`), name);
  for (const name of ["settings", "measured", "profile"])
    assert.ok(!suites.includes(`${name}.e2e.ts`), name);
});

void test("a file counts however it loads the steps that open the forms", () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-guard-suite-"));
  try {
    writeFileSync(join(folder, "steps.ts"), "await startFormServer();\n");
    writeFileSync(join(folder, "bare.e2e.ts"), 'import "./steps.ts";\n');
    writeFileSync(join(folder, "late.e2e.ts"), 'await import("./steps.ts");\n');
    writeFileSync(join(folder, "other.e2e.ts"), "export {};\n");
    assert.deepEqual(formSuites(folder), ["bare.e2e.ts", "late.e2e.ts"]);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

void test("a folder with no such file fails, so a release never passes on an empty suite", () => {
  assert.throws(() => formSuites(import.meta.dirname), /holds no test of the forms/);
});
