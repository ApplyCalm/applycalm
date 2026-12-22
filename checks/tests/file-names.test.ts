import assert from "node:assert/strict";
import { test } from "node:test";
import { findNameFaults } from "../file-names.ts";

const faulty = (files: readonly string[]) => findNameFaults(files).map(({ file }) => file);

void test("ordinary names pass, also ones that start like a device's", () => {
  const files = [
    "README.md",
    "src/auxiliary.ts",
    "src/console.ts",
    "tests/جمع.test.ts",
    ".oxlintrc.json",
  ];
  assert.deepEqual(faulty(files), []);
});

for (const file of [
  "spikes/aux.ts",
  "src/Con/index.ts",
  "docs/nul",
  "src/com1.test.ts",
  "docs/what?.md",
  "docs/a:b.md",
  "docs/ends./a.md",
  "docs/ends ",
])
  void test(`${file} is a fault, as Windows cannot hold it`, () => {
    assert.deepEqual(faulty([file]), [file]);
  });

void test("two paths that differ only in case are a fault", () => {
  assert.deepEqual(faulty(["src/Card.tsx", "src/card.tsx"]), ["src/card.tsx"]);
});
