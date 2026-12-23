import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyPatches,
  bound,
  changedLines,
  checkPatches,
  fitting,
  type Patch,
  type TailorableCv,
} from "../src/patches.ts";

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

const ADDED: Patch = {
  kind: "add_bullet",
  entry: 11,
  before: 0,
  text: "Led the booking team of four.",
  cites: [11, 13],
};
const REMOVED: Patch = { kind: "remove_bullet", entry: 11, bullet: 0, cites: [11] };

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

void test("a line is added before any line of its entry or after the last, and cites that entry", () => {
  const last: Patch = { ...ADDED, before: 2 };
  assert.deepEqual(checkPatches(CV, CITABLE, [ADDED, last]).rejected, []);
  assert.deepEqual(
    reasons([
      { ...ADDED, before: 3 },
      { ...ADDED, before: -1 },
      { ...ADDED, before: 0.5 },
      { ...ADDED, entry: 13, cites: [13] },
      { ...ADDED, cites: [12] },
      { ...ADDED, text: " " },
      { ...ADDED, cites: [] },
    ]),
    [
      [0, "no_such_place"],
      [1, "no_such_place"],
      [2, "no_such_place"],
      [3, "no_such_place"],
      [4, "cites_other_entry"],
      [5, "empty_text"],
      [6, "no_citation"],
    ],
  );
});

void test("a removed line is one the CV has, and its change cites its entry", () => {
  assert.deepEqual(checkPatches(CV, CITABLE, [REMOVED]).rejected, []);
  assert.deepEqual(
    reasons([
      { ...REMOVED, bullet: 2 },
      { ...REMOVED, entry: 13, cites: [13] },
      { ...REMOVED, cites: [12] },
      { ...REMOVED, cites: [99] },
    ]),
    [
      [0, "no_such_bullet"],
      [1, "no_such_bullet"],
      [2, "cites_other_entry"],
      [3, "unknown_entry"],
    ],
  );
});

void test("one line is rewritten or removed once, and any number of lines are added at one place", () => {
  assert.deepEqual(
    reasons([
      REMOVED,
      { ...BULLET, bullet: 0 },
      REMOVED,
      ADDED,
      { ...ADDED, text: "Hired two of its engineers." },
      BULLET,
      { ...REMOVED, bullet: 1 },
    ]),
    [
      [1, "conflicts"],
      [2, "conflicts"],
      [6, "conflicts"],
    ],
  );
});

void test("each change names its line as the CV had it, so the person may keep any of them", () => {
  const second: Patch = { ...ADDED, text: "Hired two of its engineers." };
  const last: Patch = { ...ADDED, before: 2, text: "Wrote its tests." };
  const all = [ADDED, second, REMOVED, BULLET, last];
  assert.deepEqual(applyPatches(CV, all).entries[0]?.bullets, [
    "Led the booking team of four.",
    "Hired two of its engineers.",
    "Halved the booking page's load time.",
    "Wrote its tests.",
  ]);
  // A line removed before it, or added before it, moves no other change.
  assert.deepEqual(applyPatches(CV, [BULLET, last]).entries[0]?.bullets, [
    "Built the booking page.",
    "Halved the booking page's load time.",
    "Wrote its tests.",
  ]);
  assert.deepEqual(applyPatches(CV, [REMOVED, last]).entries[0]?.bullets, [
    "Cut load time by half.",
    "Wrote its tests.",
  ]);
  assert.deepEqual(
    applyPatches(CV, [last, BULLET, REMOVED]),
    applyPatches(CV, [REMOVED, BULLET, last]),
  );
  assert.deepEqual(applyPatches(CV, all).entries[1], CV.entries[1]);
});

void test("an entry may lose every line", () => {
  const both = [REMOVED, { ...REMOVED, bullet: 1 }];
  assert.deepEqual(checkPatches(CV, CITABLE, both).rejected, []);
  assert.deepEqual(applyPatches(CV, both).entries[0], { id: 11, bullets: [] });
});

void test("an entry's lines show each change where it lands, a removed line still in its place", () => {
  const changes = checkPatches(CV, CITABLE, [ADDED, REMOVED, BULLET]).accepted;
  const [first] = CV.entries;
  assert.ok(first);
  assert.deepEqual(
    changedLines(first, changes).map(({ text, was, change }) => [
      change?.kind ?? "same",
      change?.index ?? null,
      text,
      was ?? null,
    ]),
    [
      ["added", 0, "Led the booking team of four.", null],
      ["removed", 1, "Built the booking page.", null],
      ["rewritten", 2, "Halved the booking page's load time.", "Cut load time by half."],
    ],
  );
  const [, second] = CV.entries;
  assert.ok(second);
  assert.deepEqual(changedLines(second, changes), [{ text: "Ran the design system." }]);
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
  assert.throws(() => applyPatches(CV, [{ ...REMOVED, bullet: 5 }]), /bullet 5 of entry 11/);
  assert.throws(() => applyPatches(CV, [{ ...ADDED, before: 5 }]), /place 5 of entry 11/);
});

const fits = (cv: TailorableCv, patches: readonly Patch[]) =>
  fitting(cv, CITABLE, bound(CV, patches)).map((found) => found.index);
const withLines = (bullets: readonly string[]): TailorableCv => ({
  ...CV,
  entries: [{ id: 11, bullets }, ...CV.entries.slice(1)],
});

void test("a kept change holds the summary, the skills or the words of its line, how many lines have those, and an added line those of the line it goes before", () => {
  const last: Patch = { ...ADDED, before: 2 };
  assert.deepEqual(bound(CV, [SUMMARY, SKILLS, BULLET, ADDED, REMOVED, last]), [
    { ...SUMMARY, line: CV.summary },
    { ...SKILLS, was: CV.skills },
    { ...BULLET, line: "Cut load time by half.", copies: 1 },
    { ...ADDED, line: "Built the booking page.", copies: 1 },
    { ...REMOVED, line: "Built the booking page.", copies: 1 },
    { ...last, line: null },
  ]);
});

void test("a change on a line that has a twin is dropped once the entry holds more or fewer of them", () => {
  const twins = withLines([
    "Built the booking page.",
    " Built the booking page.",
    "Cut load time by half.",
  ]);
  // A removal, an added line and a rewrite each name a twin, and one rewrite names the third line.
  const kept = bound(twins, [REMOVED, ADDED, BULLET, { ...BULLET, bullet: 2 }]);
  const stay = (cv: TailorableCv) => fitting(cv, CITABLE, kept).map((found) => found.index);
  assert.deepEqual(kept[0], { ...REMOVED, line: "Built the booking page.", copies: 2 });
  assert.deepEqual(kept[2], { ...BULLET, line: " Built the booking page.", copies: 2 });
  assert.deepEqual(stay(twins), [0, 1, 2, 3]);
  // The person deleted one twin: the other stands at the same place with the same words.
  assert.deepEqual(stay(CV), []);
  const third = withLines([...(twins.entries[0]?.bullets ?? []), "Built the booking page."]);
  assert.deepEqual(stay(third), [3]);
  const fewer = withLines([
    "Ran the booking page.",
    "Built the booking page.",
    "Cut load time by half.",
  ]);
  assert.deepEqual(stay(fewer), [3]);
});

void test("a change kept with its words and no number of lines is held by its words and place", () => {
  const twins = withLines(["Built the booking page.", "Built the booking page."]);
  const kept = [{ ...REMOVED, line: "Built the booking page." }];
  const stay = (cv: TailorableCv) => fitting(cv, CITABLE, kept).map((found) => found.index);
  assert.deepEqual(stay(twins), [0]);
  assert.deepEqual(stay(CV), [0]);
  // The person edited the line, or put another in its place.
  assert.deepEqual(stay(withLines(["Built the booking pages.", "Built the booking page."])), []);
  assert.deepEqual(stay(withLines([])), []);
});

void test("a change whose line the person edited is dropped, and the rest keep their places", () => {
  const edited = withLines(["Built the booking page.", "Cut the load time by 60%."]);
  assert.deepEqual(fits(CV, [REMOVED, BULLET, SUMMARY]), [0, 1, 2]);
  assert.deepEqual(fits(edited, [REMOVED, BULLET, SUMMARY]), [0, 2]);
});

void test("a new summary is dropped once the person edited the summary it was to replace", () => {
  const edited = { ...CV, summary: "Four years of maps." };
  assert.deepEqual(fits(edited, [SUMMARY, SKILLS, BULLET]), [1, 2]);
  assert.deepEqual(fits({ ...CV, summary: ` ${CV.summary} ` }, [SUMMARY]), [0]);
  // One an earlier build kept holds no words to compare.
  assert.equal(fitting(edited, CITABLE, [SUMMARY]).length, 1);
});

void test("a new order of skills is dropped once the person gave them another", () => {
  const ordered = { ...CV, skills: CV.skills.toReversed() };
  assert.deepEqual(fits(ordered, [SUMMARY, SKILLS]), [0]);
  assert.equal(fitting(ordered, CITABLE, [SKILLS]).length, 1);
});

void test("a change whose line moved to another place is dropped", () => {
  const moved = withLines(["Joined in 2021.", "Built the booking page.", "Cut load time by half."]);
  assert.deepEqual(fits(moved, [REMOVED, BULLET, ADDED]), []);
});

void test("a line added last is dropped once the entry has another last line", () => {
  const last: Patch = { ...ADDED, before: 2 };
  assert.deepEqual(fits(CV, [last]), [0]);
  assert.deepEqual(fits(withLines([...(CV.entries[0]?.bullets ?? []), "Hired two."]), [last]), []);
  assert.deepEqual(fits(withLines(["Built the booking page."]), [last]), []);
});

void test("space around a line is not its words, so a line saved again without it keeps its change", () => {
  const spaced = withLines(["Built the booking page.", "  Cut load time by half. "]);
  assert.deepEqual(fitting(spaced, CITABLE, bound(CV, [BULLET])).length, 1);
  assert.deepEqual(fitting(CV, CITABLE, bound(spaced, [BULLET])).length, 1);
});

void test("a change kept with no words is held by its place alone, and one the checks reject still goes", () => {
  const edited = withLines(["Built the booking page.", "Cut the load time by 60%."]);
  assert.deepEqual(
    fitting(edited, CITABLE, [BULLET]).map((found) => found.index),
    [0],
  );
  assert.deepEqual(fitting(withLines(["Built the booking page."]), CITABLE, [BULLET]), []);
});

void test("binding a change the CV has no line for fails", () => {
  assert.throws(() => bound(CV, [{ ...BULLET, bullet: 4 }]), /bullet 4 of entry 11/);
});
