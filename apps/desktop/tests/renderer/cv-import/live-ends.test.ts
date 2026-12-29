// The end of a job in the review of an import, where nobody wrote one or the file's is before its
// start. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { agentsEnd, readSave } from "../../../src/renderer/cv-import/live.ts";
import { FIELD, startingFields } from "../../../src/shared/import-fields.ts";
import type { ImportReview } from "../../../src/shared/import-review.ts";

/** The review's fields as they start, with `edits` written over them. */
const startedWith =
  (review: ImportReview, edits: Readonly<Record<string, string>>) =>
  (name: string): string =>
    ({ ...startingFields(review), ...edits })[name] ?? "";

void test("an end nobody wrote is the agent's, now, or a year read as the job form reads one", () => {
  const job = {
    id: "orchard",
    type: "role",
    title: "Support engineer",
    text: "",
    skills: [],
    files: [],
    from: "2021-03",
    to: "2024",
    askedEnd: "2024",
  } as const;
  const group = { org: "Orchard Lane", role: job.title, from: job.from, to: job.to, known: false };
  const review: ImportReview = {
    cvs: [],
    contact: [],
    groups: [{ ...group, entries: [job] }],
    newSkills: [],
    nameMissing: false,
  };
  const [end, year] = [FIELD.entryEnd("orchard"), FIELD.entryEndYear("orchard")];
  const saved = (changed: Record<string, string>) => {
    const read = readSave(review, startedWith(review, changed));
    return "input" in read ? read.input.ends : read.problems;
  };
  assert.deepEqual(saved({}), { [end]: "required" });
  assert.deepEqual(saved({ [end]: "ended" }), [{ id: "orchard", end: "ended" }]);
  assert.deepEqual(saved({ [end]: "now" }), [{ id: "orchard", end: "now" }]);
  assert.deepEqual(saved({ [end]: "other", [year]: " ٢٠٢٣ " }), [{ id: "orchard", end: "2023" }]);
  assert.deepEqual(saved({ [end]: "other" }), { [year]: "year" });
  assert.deepEqual(saved({ [end]: "other", [year]: "23" }), { [year]: "year" });
  assert.deepEqual(saved({ [end]: "other", [year]: "2019" }), { [year]: "toBeforeFrom" });

  // The agent's own end is held to the same rule as one the person writes, so an early one is no choice.
  const offered = (askedEnd: string) => agentsEnd({ ...job, askedEnd });
  assert.deepEqual(["2020", "2021-02", "2021", "2021-03"].map(offered), [
    undefined,
    undefined,
    "2021",
    "2021-03",
  ]);
  // A review saved before that rule may hold the choice, which nothing on the screen shows any more.
  const early: ImportReview = {
    ...review,
    groups: [{ ...group, entries: [{ ...job, askedEnd: "2020" }] }],
  };
  assert.deepEqual(readSave(early, startedWith(early, { [end]: "ended" })), {
    problems: { [end]: "required" },
  });
});

void test("a job of files is asked for its end even when its row is unticked, and one built is not", () => {
  const job = {
    id: "corvid",
    type: "role",
    title: "Guide",
    text: "",
    skills: [],
    files: [],
    from: "2020",
    to: "2019",
    askedEnd: "2019",
  } as const;
  const group = { org: "Corvid Studio", role: "Guide", from: "2020", to: "2019", known: false };
  const review: ImportReview = {
    cvs: [],
    contact: [],
    groups: [{ ...group, entries: [job] }],
    newSkills: [],
    nameMissing: false,
  };
  const unticked = { [FIELD.keep("corvid")]: "" };
  // The import saves the job either way, with its title and dates.
  assert.deepEqual(readSave(review, startedWith(review, unticked)), {
    problems: { [FIELD.entryEnd("corvid")]: "required" },
  });
  const built = { ...review, unsaid: [] };
  assert.ok("input" in readSave(built, startedWith(built, unticked)));
});
