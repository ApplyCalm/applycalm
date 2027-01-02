// How a list names the computer's one import, and when that waits for the person. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TFunction } from "i18next";
import { importRow, waitsForPerson } from "../../../src/screens/cvs/import-row.ts";
import { wordsIn } from "../../../src/words.ts";

const { t }: { readonly t: TFunction } = wordsIn("en");
const FILE = "cv.pdf";
const told = (kind: "other" | "file" | "reading" | "review") =>
  kind === "other" ? ({ at: 1, kind } as const) : ({ at: 1, kind, file: FILE } as const);

void test("the row names the press that comes next, and says what the computer does", () => {
  const plain = { label: "New CV from a file", note: undefined };
  assert.deepEqual(importRow(t, undefined), plain);
  const other = importRow(t, told("other"));
  assert.equal(other.label, plain.label);
  assert.match(other.note ?? "", /busy with another CV/u);
  assert.match(importRow(t, told("reading")).note ?? "", /reading .*cv\.pdf/u);
  assert.match(importRow(t, told("file")).note ?? "", /^Go on with .*cv\.pdf/u);
  const review = importRow(t, told("review"));
  assert.equal(review.label, "Check your new CV");
  assert.match(review.note ?? "", /cv\.pdf/u);
});

void test("a file waits for the person until the AI reads it, and again when that is over", () => {
  const waits = (["other", "file", "reading", "review"] as const).filter((kind) =>
    waitsForPerson(told(kind)),
  );
  assert.deepEqual(waits, ["file", "review"]);
  assert.equal(waitsForPerson(undefined), false);
});
