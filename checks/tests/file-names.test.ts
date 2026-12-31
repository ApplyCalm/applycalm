import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { findNameFaults } from "../file-names.ts";
import { gitIn, namedPaths } from "../lib.ts";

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

void test("a file whose name a folder has in another case is a fault, whichever comes first", () => {
  const files = ["src/Panel", "src/panel/view.ts", "src/Panel.ts"];
  for (const listed of [files, files.toReversed()]) assert.deepEqual(faulty(listed), ["src/Panel"]);
  assert.deepEqual(faulty(["src/Panel.ts", "src/panel/view.ts", "src/panel/edit.ts"]), []);
});

void test("a tracked file the checkout leaves out is named, and one deleted here is not", () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-names-"));
  try {
    gitIn(folder, ["init", "--quiet"]);
    for (const name of ["left-out.png", "deleted.md", "kept.md"])
      writeFileSync(join(folder, name), "");
    gitIn(folder, ["add", "--all"]);
    // As GitHub's checkout does with the design pictures.
    gitIn(folder, ["config", "core.sparseCheckout", "true"]);
    writeFileSync(join(folder, ".git/info/sparse-checkout"), "/*\n!/*.png\n");
    gitIn(folder, ["read-tree", "--reset", "-u", gitIn(folder, ["write-tree"]).trim()]);
    rmSync(join(folder, "deleted.md"));
    writeFileSync(join(folder, "new.md"), "");
    const names = namedPaths((args) => gitIn(folder, args));
    assert.deepEqual(names.toSorted(), ["kept.md", "left-out.png", "new.md"]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
