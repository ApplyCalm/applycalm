// What the person changes on a CV's form, and what becomes of it when the CV changed meanwhile.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CV_TEMPLATES } from "../../../../packages/resume-engine/src/templates.ts";
import {
  addedEntry,
  draftOf,
  type CvDraft,
  isChanged,
  movedBy,
  onto,
  problemsOf,
  saveOf,
  shownEntries,
  skillsOf,
  TEMPLATES,
  theirSkills,
  typing,
} from "../../src/jobs/cv-draft.ts";
import { MAPS } from "./cv-here.ts";

const typed = (change: Partial<CvDraft["form"]>) => typing(draftOf(MAPS), change);

void test("a form nobody changed has nothing to save, and typing the same back leaves none", () => {
  assert.equal(isChanged(draftOf(MAPS)), false);
  assert.equal(isChanged(typed({ title: "Teacher" })), true);
  assert.equal(isChanged(typed({ title: MAPS.title })), false);
  assert.equal(isChanged(typed({ entries: ["2", "1"] })), true);
});

void test("a save names the CV as the person read it, with no room around the words", () => {
  const draft = typed({ name: " Teaching ", summary: "Teaches.\n" });
  assert.deepEqual(saveOf(draft), {
    id: "4",
    name: "Teaching",
    language: "en",
    title: "Cartographer",
    summary: "Teaches.",
    entries: ["1"],
    skillOrder: [],
    template: "modern",
    mark: MAPS.mark,
  });
});

void test("a name is needed, and a summary has a longest length", () => {
  assert.deepEqual(problemsOf(typed({ name: "  " })), { name: true, summary: false });
  assert.deepEqual(problemsOf(typed({ summary: "a".repeat(2001) })), {
    name: false,
    summary: true,
  });
  assert.deepEqual(problemsOf(typed({ summary: `${"a".repeat(2000)} ` })), {
    name: false,
    summary: false,
  });
});

void test("a row moves one place, and never past an end", () => {
  assert.deepEqual(movedBy(["a", "b", "c"], "b", -1), ["b", "a", "c"]);
  assert.deepEqual(movedBy(["a", "b", "c"], "b", 1), ["a", "c", "b"]);
  assert.deepEqual(movedBy(["a", "b"], "a", -1), ["a", "b"]);
  assert.deepEqual(movedBy(["a", "b"], "b", 1), ["a", "b"]);
  assert.deepEqual(movedBy(["a", "b"], "gone", 1), ["a", "b"]);
});

void test("the skills follow the entries on the form, those the person ordered first", () => {
  const both = typed({ entries: ["1", "2"] });
  assert.deepEqual(skillsOf(both), ["QGIS", "SQL", "Driving"]);
  assert.deepEqual(skillsOf(typing(both, { skillOrder: ["Driving", "SQL"] })), [
    "Driving",
    "SQL",
    "QGIS",
  ]);
  assert.deepEqual(
    shownEntries(addedEntry(typed({}), "2")).map(({ name }) => name),
    ["Cartographer", "Courier"],
  );
});

void test("what only the computer changed comes in, and what the person typed stays", () => {
  const draft = typed({ title: "Teacher" });
  const now = { ...MAPS, mark: "b".repeat(64), summary: "Draws train maps." };
  const next = onto(draft, now);
  assert.deepEqual([next.form.title, next.form.summary], ["Teacher", "Draws train maps."]);
  assert.deepEqual(next.theirs, {});
  assert.equal(saveOf(next).mark, now.mark);
});

void test("a part that both changed keeps the person's words and shows the computer's", () => {
  const now = { ...MAPS, mark: "b".repeat(64), title: "Map maker", entries: ["2"] };
  const next = onto(typed({ title: "Teacher", entries: ["1", "2"] }), now);
  assert.deepEqual([next.form.title, next.form.entries], ["Teacher", ["1", "2"]]);
  assert.deepEqual(next.theirs, { title: "Map maker", entries: ["2"] });
  // Both wrote the same, so there is nothing to choose.
  assert.deepEqual(onto(typed({ title: "Map maker" }), now).theirs, {});
  // The computer's words stay in sight after one more change there of something else.
  const again = onto(next, { ...now, mark: "c".repeat(64), name: "Maps 2" });
  assert.deepEqual([again.theirs.title, again.form.name], ["Map maker", "Maps 2"]);
});

void test("the computer's skills are those of its own entries, and not of the form's", () => {
  const now = { ...MAPS, mark: "b".repeat(64), entries: ["2"], skillOrder: ["Driving"] };
  const both = typed({ entries: ["1"], skillOrder: ["SQL", "QGIS"] });
  const next = onto(typing(both, { entries: ["1", "2"] }), now);
  assert.deepEqual(skillsOf(next), ["SQL", "QGIS", "Driving"]);
  assert.deepEqual(skillsOf(draftOf(next.base)), ["Driving"]);
  assert.deepEqual(theirSkills(next), ["Driving"]);
  assert.equal(theirSkills(typed({ title: "Teacher" })), undefined);
});

void test("an entry that may no longer be in a CV leaves the form, which says what is there", () => {
  const now = { ...MAPS, mark: "b".repeat(64), choices: MAPS.choices.slice(0, 1) };
  const next = onto(typed({ entries: ["2", "1"] }), now);
  assert.deepEqual(next.form.entries, ["1"]);
  assert.deepEqual(next.lost, ["Courier"]);
  assert.deepEqual(onto(typed({ title: "Teacher" }), now).lost, []);
});

void test("the phone offers the very templates the computer prints", () => {
  assert.deepEqual(TEMPLATES, CV_TEMPLATES);
});
