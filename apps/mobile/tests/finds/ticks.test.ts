// Which ticks a person can make and which stand, and the CV each ticked job goes with.
import assert from "node:assert/strict";
import { test } from "node:test";
import { jobCvs } from "../../src/finds/cvs-of-jobs.ts";
import { stillTicked, ticked, type Ticked } from "../../src/finds/ticks.ts";
import { job } from "./look-here.ts";

const ids = (ticks: readonly Ticked[]) => ticks.map(({ id }) => id).join();

void test("at most ten jobs are ticked, and a second press takes one off", () => {
  const jobs = Array.from({ length: 11 }, (_none, at) => job(String(at)));
  const all = jobs.reduce<readonly Ticked[]>((ticks, one) => ticked(ticks, one), []);
  assert.equal(all.length, 10);
  assert.equal(ids(ticked(all, job("3"))), "0,1,2,4,5,6,7,8,9");
});

void test("a job with an application or a no takes no tick, and loses the one it had", () => {
  assert.equal(ids(ticked([], job("1", { application: "4" }))), "");
  assert.equal(ids(ticked([], job("1", { no: true, group: "out" }))), "");
  const had = [
    { id: "1", leftOut: false },
    { id: "2", leftOut: false },
    { id: "3", leftOut: false },
  ];
  const now = stillTicked(had, [job("1", { application: "4" }), job("2", { no: true })]);
  assert.deepEqual(now, { ticks: [], leftOut: 0 });
});

void test("each job goes with the CV picked, else the one that fits, else the one used last", () => {
  const cvs = [
    { id: "4", name: "Maps", title: "" },
    { id: "5", name: "Web", title: "" },
  ];
  const jobs = [job("1", { cv: "5" }), job("2"), job("3", { cv: "9" })];
  const chosen = jobCvs(jobs, cvs, new Map([["1", "4"]]));
  assert.deepEqual(
    chosen.map(({ cv, best }) => [cv.id, best]),
    [
      ["4", false],
      ["4", false],
      ["4", false],
    ],
  );
  assert.deepEqual(
    jobCvs(jobs, cvs, new Map()).map(({ cv, best }) => [cv.id, best]),
    [
      ["5", true],
      ["4", false],
      ["4", false],
    ],
  );
  assert.deepEqual(jobCvs(jobs, [], new Map()), []);
});
