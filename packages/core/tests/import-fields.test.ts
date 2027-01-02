import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { FIELD, FieldNameSchema, fieldsOf, startingFields } from "../src/import-fields.ts";
import type { ImportReview } from "../src/import-review.ts";

// Made-up data only (AGENTS.md, rule 8).
const REVIEW: ImportReview = {
  cvs: [
    { file: "rana-support.pdf", language: "en", name: "Support", title: "Support engineer" },
    { file: "rana-support.docx", language: "en", name: "Support 2", title: "" },
  ],
  contact: [{ field: "phone", choices: ["+44 7700 900481", "+44 7700 900127"] }],
  groups: [
    {
      org: "Orchard Lane",
      role: "Support engineer",
      from: "2021",
      to: null,
      known: false,
      entries: [
        { id: "orchard", type: "role", title: "Support engineer", text: "", skills: [], files: [] },
        { id: "help", type: "project", title: "Help pages", text: "", skills: [], files: [] },
      ],
    },
  ],
  newSkills: [],
  nameMissing: false,
};

void test("the review comes back as the person left it, but for a fact no longer offered", () => {
  const changed = {
    [FIELD.cvName(0)]: "Help desk",
    [FIELD.keep("help")]: "",
    [FIELD.contact("phone")]: "+44 7700 900127",
  };
  assert.deepEqual(fieldsOf(REVIEW, changed), { ...startingFields(REVIEW), ...changed });
  const gone = { ...changed, [FIELD.contact("phone")]: "+44 7700 900999" };
  assert.equal(fieldsOf(REVIEW, gone)[FIELD.contact("phone")], "+44 7700 900481");
  assert.equal(fieldsOf(REVIEW, gone)[FIELD.cvName(0)], "Help desk");
});

void test("the main process takes the review's own field names, and no other", () => {
  const known = Schema.is(FieldNameSchema);
  const link = FIELD.link(`https://rana.example/${"a".repeat(470)}?of=1#2`);
  const names = [...Object.keys(startingFields(REVIEW)), FIELD.fullName, FIELD.cvSummary(0), link];
  assert.deepEqual(
    names.filter((name) => !known(name)),
    [],
  );
  for (const name of [
    "",
    "name",
    "cv-x-name",
    `keep-${"a".repeat(65)}`,
    "entry-help-dates",
    "link-",
  ])
    assert.equal(known(name), false, name);
});
