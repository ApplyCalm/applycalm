import assert from "node:assert/strict";
import { test } from "node:test";
import { sourceOf } from "../../../src/renderer/cv-import/view.ts";

// Made-up data only (AGENTS.md, rule 8).
void test("an entry found in two files, merged into one, names both", () => {
  assert.deepEqual(sourceOf(["rana-support.pdf", "rana-support.docx"]), { both: true });
});

void test("an entry found in one file names that file", () => {
  assert.deepEqual(sourceOf(["rana-support.pdf"]), { only: "rana-support.pdf" });
});

void test("an entry with no file named says nothing about where it came from", () => {
  assert.equal(sourceOf([]), undefined);
});
