// The CV each chosen job goes with. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { jobCvs } from "../../../src/renderer/find/start-cvs.ts";
import type { FoundJob } from "../../../src/shared/find-jobs.ts";

const job = (id: string, cv: string | null): FoundJob => ({
  id,
  title: `Map Editor ${id}`,
  company: "Kestrel Maps",
  place: "",
  pay: "",
  wishes: {},
  facts: [],
  verdict: "good",
  fits: null,
  gap: null,
  cv,
  application: null,
});
const cv = (id: string) => ({ id, name: `CV ${id}`, title: "" });
const CVS = [cv("7"), cv("8")];
const told = ({ rows, together }: ReturnType<typeof jobCvs>) => ({
  rows: rows.map((row) => [row.job.id, row.cv.id, row.best]),
  together,
});
const NONE = new Map<string, string>();

void test("jobs that one CV fits best show it once", () => {
  assert.deepEqual(told(jobCvs([job("1", "8"), job("2", "8")], CVS, NONE)), {
    rows: [
      ["1", "8", true],
      ["2", "8", true],
    ],
    together: true,
  });
});

void test("jobs that fit different CVs name each, and a pick changes its own job alone", () => {
  const jobs = [job("1", "8"), job("2", "7")];
  assert.deepEqual(told(jobCvs(jobs, CVS, new Map([["1", "7"]]))), {
    rows: [
      ["1", "7", false],
      ["2", "7", true],
    ],
    together: false,
  });
});

void test("a job nobody compared, or whose CV is gone, takes the CV used last", () => {
  assert.deepEqual(told(jobCvs([job("1", null), job("2", "9")], CVS, new Map([["1", "9"]]))), {
    rows: [
      ["1", "7", false],
      ["2", "7", false],
    ],
    together: true,
  });
});

void test("with no CV no job has one", () => {
  assert.deepEqual(told(jobCvs([job("1", null)], [], NONE)), { rows: [], together: true });
});
