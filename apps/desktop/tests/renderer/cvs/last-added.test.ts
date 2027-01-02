import assert from "node:assert/strict";
import { test } from "node:test";
import { addedOn } from "../../../src/renderer/cvs/last-added.ts";

// Made-up data only (AGENTS.md, rule 8).
const CVS = [
  { id: "7", name: "Shop" },
  { id: "8", name: "Library" },
  { id: "3", name: "Older" },
];

void test("the note names each CV the import made, and each file it made none from", () => {
  assert.deepEqual(addedOn(CVS, "8", { cvs: [8, 7], leftOut: ["scan.pdf"] }), {
    names: ["Library", "Shop"],
    leftOut: ["scan.pdf"],
  });
});

void test("a CV the person removed since is not named", () => {
  assert.deepEqual(addedOn(CVS, "8", { cvs: [8, 9], leftOut: [] }), {
    names: ["Library"],
    leftOut: [],
  });
});

void test("with no word of the import that made the open CV, the note names that CV alone", () => {
  const open = { names: ["Older"], leftOut: [] };
  assert.deepEqual(addedOn(CVS, "3", undefined), open);
  assert.deepEqual(addedOn(CVS, "3", { cvs: [8], leftOut: ["scan.pdf"] }), open);
});

void test("no other CV stands in for one that was removed", () => {
  assert.equal(addedOn(CVS, "9", { cvs: [9, 7], leftOut: ["scan.pdf"] }), undefined);
  assert.equal(addedOn(CVS, "9", undefined), undefined);
});

void test("the note says of a phone's Save that a phone made it, and of no other", () => {
  assert.deepEqual(addedOn(CVS, "8", { cvs: [8], leftOut: [], phone: true }), {
    names: ["Library"],
    leftOut: [],
    phone: true,
  });
  assert.deepEqual(addedOn(CVS, "3", { cvs: [8], leftOut: [], phone: true }), {
    names: ["Older"],
    leftOut: [],
  });
});
