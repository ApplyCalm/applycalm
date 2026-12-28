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

const at = (one: string, other: string) =>
  sameJob({ ...JOB, place: one }, { ...JOB, place: other });

void test("one place with more said of it has a mark after its name, or is another place", () => {
  for (const more of ["Berlin (Remote)", "Berlin - Mitte", "Berlin/Germany", "Berlin | Hybrid"])
    assert.ok(at("Berlin", more) && at(more, "Berlin"), more);
  for (const [one, other] of [
    ["London", "London Bridge"],
    ["York", "York Harbor"],
    ["King", "King's Lynn"],
    ["Stratford", "Stratford-upon-Avon, UK"],
  ] as const)
    assert.ok(!at(one, other) && !at(other, one), other);
  assert.ok(at("New York", "New-York, NY"));
});

const titled = (title: string) => ({ ...JOB, title });

void test("a note for every gender says nothing of the job, and a licence or a language does", () => {
  for (const note of ["(m/w/d)", "[F/M/X]", "(h/f)", "(m/ž)", "(м/ж)", "(m|w|div)", "(M/V)"])
    assert.ok(sameJob(titled("Driver"), titled(`Driver ${note}`)), note);
  for (const kind of ["(B/C)", "(C/D)", "(D/F)", "(C/E)", "(A/B)", "(L/M)"])
    assert.ok(!sameJob(titled("Driver"), titled(`Driver ${kind}`)), kind);
  assert.ok(!sameJob(titled("Driver (B/C)"), titled("Driver (C/D)")));
});

void test("a letter with a mark over it is that letter, as some sites leave the mark out", () => {
  const other = { title: "Frontend Engineer", company: "Kestrel Maps", place: "Zurich" };
  assert.ok(sameJob({ ...JOB, place: "Zürich, Schweiz" }, other));
  assert.ok(sameJob({ ...other, company: "Café Kestrel" }, { ...other, company: "Cafe Kestrel" }));
});

void test("a company whose name one list writes as one word is the same company", () => {
  // The address of an employer's public list has it so.
  assert.ok(sameJob(JOB, { ...JOB, company: "Kestrelmaps" }));
  assert.ok(sameJob({ ...JOB, company: "kestrel-maps GmbH" }, { ...JOB, company: "KestrelMaps" }));
  assert.ok(!sameJob(JOB, { ...JOB, company: "Kestrelmap" }));
  assert.ok(!sameJob({ ...JOB, title: "Front End" }, { ...JOB, title: "Frontend" }));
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
