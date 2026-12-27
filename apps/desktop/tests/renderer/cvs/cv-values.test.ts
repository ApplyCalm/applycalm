import assert from "node:assert/strict";
import { test } from "node:test";
import { type CvPicks, readCv } from "../../../src/renderer/cvs/cv-values.ts";

// Made-up data only (AGENTS.md, rule 8).
const PICKS: CvPicks = {
  id: "2",
  language: "en",
  entries: ["1"],
  skillOrder: ["QGIS"],
  template: "modern",
  mark: "a".repeat(64),
};
const fields = (values: Readonly<Record<string, string>>) => (name: string) => values[name] ?? "";

void test("a CV's form sends its texts without the space around them, and what was picked", () => {
  const read = readCv(fields({ name: " Maps ", title: "Cartographer ", summary: "" }), PICKS);
  assert.deepEqual(read, { input: { ...PICKS, name: "Maps", title: "Cartographer", summary: "" } });
});

void test("a CV with no name, or a summary past its length, names what is wrong", () => {
  const read = readCv(fields({ name: "  ", summary: "m".repeat(2001) }), PICKS);
  assert.deepEqual(read, { problems: { name: "required", summary: "tooLong" } });
});
