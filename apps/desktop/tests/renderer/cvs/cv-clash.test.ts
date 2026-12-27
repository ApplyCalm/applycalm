// What a CV says now that it did not say when its form was opened. Made-up data only (AGENTS.md,
// rule 8).
import { deepEqual } from "node:assert/strict";
import { test } from "node:test";
import { changedParts } from "../../../src/renderer/cvs/cv-clash.ts";

const OPENED = {
  id: "2",
  name: "Support",
  language: "en",
  title: "Support engineer",
  summary: "Answers people.",
  entries: ["1", "2"],
  skillOrder: ["SQL"],
  template: "modern",
} as const;

void test("only the parts that changed are named, in the form's order", () => {
  const newer = { ...OPENED, entries: ["2", "1"], title: "Lead" };
  deepEqual(changedParts(OPENED, newer), ["title", "entries"]);
  deepEqual(changedParts(OPENED, { ...OPENED, skillOrder: [], template: "compact" }), [
    "template",
    "skillOrder",
  ]);
});

void test("a change of what the CV shows and the form does not hold names no part", () => {
  deepEqual(changedParts(OPENED, { ...OPENED, entries: ["1", "2"] }), []);
});
