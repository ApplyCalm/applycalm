import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPatches, checkPatches, type Patch, type TailorableCv } from "../src/patches.ts";

// Made-up person and jobs only (AGENTS.md, rule 8).
const CV: TailorableCv = {
  summary: "Frontend developer who builds booking tools.",
  skills: ["CSS", "React", "TypeScript"],
  entries: [
    { id: 11, bullets: ["Built the booking page.", "Cut load time by half."] },
    { id: 12, bullets: ["Ran the design system."] },
  ],
};
// Entry 13 is in the profile but not in this CV, which a summary may still cite.
const CITABLE: ReadonlySet<number> = new Set([11, 12, 13]);

const SUMMARY: Patch = {
  kind: "replace_summary",
  text: "Frontend developer who builds fast booking tools in React.",
  cites: [11, 13],
};
const SKILLS: Patch = {
  kind: "reorder_skills",
  skills: ["React", "TypeScript", "CSS"],
  cites: [11],
};
const BULLET: Patch = {
  kind: "rewrite_bullet",
  entry: 11,
  bullet: 1,
  text: "Halved the booking page's load time.",
  cites: [11],
};

const reasons = (patches: readonly Patch[]) =>
  checkPatches(CV, CITABLE, patches).rejected.map((found) => [found.index, found.reason]);

void test("a patch that cites entries of the profile is accepted", () => {
  const checked = checkPatches(CV, CITABLE, [SUMMARY, SKILLS, BULLET]);
  assert.deepEqual(
    checked.accepted.map((found) => found.index),
    [0, 1, 2],
  );
  assert.deepEqual(checked.rejected, []);
});

void test("a patch without a valid citation is rejected", () => {
  assert.deepEqual(
    reasons([
      { ...SUMMARY, cites: [] },
      { ...SKILLS, cites: [99] },
      { ...SUMMARY, cites: [11, 99] },
    ]),
    [
      [0, "no_citation"],
      [1, "unknown_entry"],
      [2, "unknown_entry"],
    ],
  );
});

void test("a rewritten bullet cites the entry it belongs to", () => {
  assert.deepEqual(reasons([{ ...BULLET, cites: [12] }]), [[0, "cites_other_entry"]]);
});

void test("a rewritten bullet names a bullet the CV has", () => {
  assert.deepEqual(
    reasons([
      { ...BULLET, bullet: 2 },
      { ...BULLET, bullet: -1 },
      { ...BULLET, bullet: 0.5 },
      { ...BULLET, entry: 13, cites: [13] },
    ]),
    [
      [0, "no_such_bullet"],
      [1, "no_such_bullet"],
      [2, "no_such_bullet"],
      [3, "no_such_bullet"],
    ],
  );
});

void test("a new order of skills holds exactly the CV's skills", () => {
  assert.deepEqual(
    reasons([
      { ...SKILLS, skills: ["React", "TypeScript"] },
      { ...SKILLS, skills: ["React", "TypeScript", "CSS", "Go"] },
      { ...SKILLS, skills: ["React", "TypeScript", "css"] },
      { ...SKILLS, skills: ["React", "React", "CSS"] },
    ]),
    [
      [0, "skills_changed"],
      [1, "skills_changed"],
      [2, "skills_changed"],
      [3, "skills_changed"],
    ],
  );
});

void test("a summary or a bullet with no words is rejected", () => {
  assert.deepEqual(
    reasons([
      { ...SUMMARY, text: "  " },
      { ...BULLET, text: "" },
    ]),
    [
      [0, "empty_text"],
      [1, "empty_text"],
    ],
  );
});

void test("a second patch to the same place is rejected, and a rejected one takes no place", () => {
  const other: Patch = { ...BULLET, text: "Made the booking page load twice as fast." };
  assert.deepEqual(
    reasons([{ ...SUMMARY, cites: [] }, SUMMARY, SUMMARY, BULLET, other, SKILLS, SKILLS]),
    [
      [0, "no_citation"],
      [2, "conflicts"],
      [4, "conflicts"],
      [6, "conflicts"],
    ],
  );
});

void test("the kept patches change only what they name", () => {
  const tailored = applyPatches(CV, [SUMMARY, SKILLS, BULLET]);
  assert.deepEqual(tailored, {
    summary: SUMMARY.text,
    skills: ["React", "TypeScript", "CSS"],
    entries: [
      { id: 11, bullets: ["Built the booking page.", "Halved the booking page's load time."] },
      { id: 12, bullets: ["Ran the design system."] },
    ],
  });
  assert.deepEqual(CV.entries[0]?.bullets, ["Built the booking page.", "Cut load time by half."]);
});

void test("any set of accepted patches applies, in any order, to the same CV", () => {
  const second: Patch = { ...BULLET, bullet: 0, text: "Built the booking page in React." };
  const all = [SUMMARY, SKILLS, BULLET, second];
  const reversed = applyPatches(CV, all.toReversed());
  assert.deepEqual(reversed, applyPatches(CV, all));
  assert.deepEqual(applyPatches(CV, [second]).entries[0]?.bullets, [
    "Built the booking page in React.",
    "Cut load time by half.",
  ]);
  assert.deepEqual(applyPatches(CV, []), CV);
});

void test("a CV keeps the fields the patches do not know", () => {
  const named = { ...CV, name: "Frontend, English", language: "en" };
  assert.equal(applyPatches(named, [SUMMARY]).name, "Frontend, English");
});

void test("applying a patch whose bullet is missing fails, and skips nothing", () => {
  assert.throws(() => applyPatches(CV, [{ ...BULLET, bullet: 5 }]), /bullet 5 of entry 11/);
});
