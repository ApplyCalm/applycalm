import assert from "node:assert/strict";
import { test } from "node:test";
import { askedAbout, cvsLosing } from "../../../src/renderer/profile/keep-out.ts";

// Made-up data only (AGENTS.md, rule 8).
const CVS = [
  { id: "1", name: "Maps", rows: ["10", "11"] },
  { id: "2", name: "Support", rows: ["10"] },
  { id: "3", name: "Writing", rows: ["11", "12"] },
];
const ENTRY = { jobId: "10", entryId: "11", name: "Charts", text: "", skills: [] };
const PLACE = { jobId: "10", entryId: "11" };
const SAVED = {
  id: "11",
  name: " Charts ",
  text: "Drew the charts.\r\nKept them fast.\n",
  skills: ["D3", "Canvas"],
  useInCvs: true,
};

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

void test("the address asks about the entry as its untouched form would send it, kept out", () => {
  assert.deepEqual(askedAbout(PLACE, SAVED, CVS), {
    jobId: "10",
    entryId: "11",
    name: "Charts",
    text: "Drew the charts.\nKept them fast.",
    skills: ["D3", "Canvas"],
    useInCvs: false,
  });
});

void test("the address asks about a skill with a comma as the entry holds it", () => {
  const held = { ...SAVED, skills: ["Sales, B2B", "SQL"] };
  assert.deepEqual(askedAbout(PLACE, held, CVS)?.skills, ["Sales, B2B", "SQL"]);
});

void test("the address asks about nothing when no CV shows the entry, or there is no entry", () => {
  assert.equal(askedAbout({ jobId: "10", entryId: "13" }, { ...SAVED, id: "13" }, CVS), undefined);
  assert.equal(askedAbout({ jobId: "10", entryId: null }, undefined, CVS), undefined);
});
