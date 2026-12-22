import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { CvEditInputSchema } from "../../src/shared/cvs.ts";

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
};

void test("the main process takes a CV's form as the page sends it", () => {
  assert.equal(takes(INPUT), true);
  assert.equal(takes({ ...INPUT, title: "", entries: [], skillOrder: [] }), true);
});

void test("it refuses a CV with no name or language, a text past its length, or an id of no row", () => {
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
  ];
  assert.deepEqual(
    refused.map((change) => takes({ ...INPUT, ...change })),
    refused.map(() => false),
  );
});
