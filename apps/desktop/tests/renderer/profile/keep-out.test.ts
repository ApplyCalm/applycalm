import assert from "node:assert/strict";
import { test } from "node:test";
import { cvsLosing } from "../../../src/renderer/profile/keep-out.ts";

// Made-up data only (AGENTS.md, rule 8).
const CVS = [
  { id: "1", name: "Maps", rows: ["10", "11"] },
  { id: "2", name: "Support", rows: ["10"] },
  { id: "3", name: "Writing", rows: ["11", "12"] },
];
const ENTRY = { jobId: "10", entryId: "11", name: "Charts", text: "", skills: [] };

void test("an entry kept out of CVs leaves each CV that shows it, and no other", () => {
  assert.deepEqual(
    cvsLosing({ ...ENTRY, useInCvs: false }, CVS).map((cv) => cv.name),
    ["Maps", "Writing"],
  );
});

void test("an entry that stays in CVs, a new one, and one no CV shows leave no CV", () => {
  assert.deepEqual(cvsLosing({ ...ENTRY, useInCvs: true }, CVS), []);
  assert.deepEqual(cvsLosing({ ...ENTRY, entryId: null, useInCvs: false }, CVS), []);
  assert.deepEqual(cvsLosing({ ...ENTRY, entryId: "13", useInCvs: false }, CVS), []);
});
