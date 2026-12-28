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
  came: null,
  no: false,
  fresh: false,
  sites: [{ place: null, site: "jobs.example.com" }],
  employer: "none",
});
const cv = (id: string) => ({ id, name: `CV ${id}`, title: "" });
const CVS = [cv("7"), cv("8")];
const told = (rows: ReturnType<typeof jobCvs>) =>
  rows.map((row) => [row.job.id, row.cv.id, row.best]);
const NONE = new Map<string, string>();

void test("each job has a line of its own with the CV that fits it best", () => {
  assert.deepEqual(told(jobCvs([job("1", "8"), job("2", "8")], CVS, NONE)), [
    ["1", "8", true],
    ["2", "8", true],
  ]);
});

void test("a pick changes its own job alone", () => {
  const jobs = [job("1", "8"), job("2", "7")];
  assert.deepEqual(told(jobCvs(jobs, CVS, new Map([["1", "7"]]))), [
    ["1", "7", false],
    ["2", "7", true],
  ]);
});

void test("a job nobody compared, or whose CV is gone, takes the CV used last", () => {
  assert.deepEqual(told(jobCvs([job("1", null), job("2", "9")], CVS, new Map([["1", "9"]]))), [
    ["1", "7", false],
    ["2", "7", false],
  ]);
});

void test("with no CV no job has one", () => {
  assert.deepEqual(told(jobCvs([job("1", null)], [], NONE)), []);
});
