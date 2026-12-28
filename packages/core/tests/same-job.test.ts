// Whether two postings are of one job (ARCHITECTURE §6.6). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { sameJob } from "../src/same-job.ts";

const JOB = { title: "Frontend Engineer", company: "Kestrel Maps", place: "Berlin" };

void test("two sites write one job in their own way", () => {
  for (const other of [
    JOB,
    { title: "FRONTEND ENGINEER (m/w/d)", company: "Kestrel Maps GmbH", place: "Berlin, Germany" },
    { title: "Frontend-Engineer [f/m/div]", company: "kestrel maps, Inc.", place: "berlin" },
  ]) {
    assert.ok(sameJob(JOB, other), JSON.stringify(other));
    assert.ok(sameJob(other, JOB), JSON.stringify(other));
  }
  const arabic = { title: "مُهندس واجهات", company: "دار الخرائط", place: "القاهرة، مصر" };
  assert.ok(sameJob(arabic, { ...arabic, title: "مهندس واجهات", place: "القاهرة" }));
});

void test("a job that differs in its title, company or place is another one", () => {
  for (const other of [
    { ...JOB, title: "Senior Frontend Engineer" },
    { ...JOB, company: "Orchard Lane" },
    { ...JOB, company: "Kestrel" },
    { ...JOB, place: "Munich, Germany" },
    // It may be any city of the country, and one that says nothing may be anywhere.
    { ...JOB, place: "Germany" },
    { ...JOB, place: "" },
  ])
    assert.ok(!sameJob(JOB, other), JSON.stringify(other));
  assert.ok(!sameJob({ ...JOB, title: "C++ developer" }, { ...JOB, title: "C# developer" }));
  // With no place on either side it may be two cities, and a list that names no company or title
  // proves nothing either.
  assert.ok(!sameJob({ ...JOB, place: "" }, { ...JOB, place: "" }));
  assert.ok(!sameJob({ ...JOB, company: "" }, { ...JOB, company: "" }));
  assert.ok(!sameJob({ ...JOB, title: "" }, { ...JOB, title: "" }));
  // A company may be called by nothing but such a word.
  assert.ok(!sameJob({ ...JOB, company: "SE" }, { ...JOB, company: "AG" }));
});
