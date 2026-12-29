import assert from "node:assert/strict";
import { test } from "node:test";
import { FIELD } from "../../../src/shared/import-fields.ts";
import { IMPORT_MAX, type ImportReview } from "../../../src/shared/import-review.ts";
import { FIELD_KEPT_MAX } from "../../../src/shared/import-state.ts";
import { notKept, tooLongNow } from "../../../src/renderer/cv-import/too-long.ts";

// Made-up data only (AGENTS.md, rule 8).
const REVIEW: ImportReview = {
  cvs: [{ file: "rana.pdf", language: "en", name: "Support", title: "Support engineer" }],
  contact: [],
  groups: [],
  nameMissing: false,
  newSkills: [],
};
const NAME = FIELD.cvName(0);
const TOO_MUCH = "a".repeat(FIELD_KEPT_MAX + 1);
const formOf = (typed: Readonly<Record<string, string>>) => (name: string) => typed[name] ?? "";

void test("a field too long to be kept says so, and the others are kept", () => {
  const values = { [FIELD.fullName]: "a".repeat(FIELD_KEPT_MAX), [NAME]: TOO_MUCH };
  assert.deepEqual(notKept(values), { [NAME]: { over: "text", max: FIELD_KEPT_MAX } });
});

void test("a field too long to be kept names the limit Save has for it", () => {
  const typed = { [NAME]: TOO_MUCH };
  const problems = { [NAME]: { over: "text", max: IMPORT_MAX.cvName } };
  assert.deepEqual(tooLongNow(REVIEW, formOf(typed), typed), problems);
  assert.deepEqual(tooLongNow(REVIEW, formOf({}), { [NAME]: "" }), {});
});
