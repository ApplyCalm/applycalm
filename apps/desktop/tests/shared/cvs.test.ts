import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { CvEditInputSchema, CvTemplateInputSchema } from "../../src/shared/cvs.ts";

const takes = Schema.is(CvEditInputSchema);
// Made-up data only (AGENTS.md, rule 8).
const INPUT = {
  id: "2",
  name: "Maps",
  language: "en",
  title: "Cartographer",
  summary: "",
  entries: ["1", "4"],
  skillOrder: ["QGIS"],
  template: "modern",
  mark: "a".repeat(64),
};

void test("the main process takes a CV's form as the page sends it", () => {
  assert.equal(takes(INPUT), true);
  assert.equal(takes({ ...INPUT, title: "", entries: [], skillOrder: [] }), true);
});

void test("it refuses a CV with no name, language or mark, a text past its length, or an id of no row", () => {
  const refused = [
    { name: " " },
    { language: "" },
    { name: "m".repeat(101) },
    { title: "m".repeat(201) },
    { summary: "m".repeat(2001) },
    { id: "" },
    { id: "2; DROP TABLE cvs" },
    { entries: ["one"] },
    { skillOrder: ["m".repeat(201)] },
    { template: "two-columns" },
    { mark: "" },
    { mark: undefined },
  ];
  assert.deepEqual(
    refused.map((change) => takes({ ...INPUT, ...change })),
    refused.map(() => false),
  );
});

void test("a template is chosen for one CV, by the name of one the app has", () => {
  const chosen = Schema.is(CvTemplateInputSchema);
  assert.equal(chosen({ id: "2", template: "compact" }), true);
  assert.equal(chosen({ id: "2", template: "two-columns" }), false);
  assert.equal(chosen({ id: "two", template: "compact" }), false);
});
