import assert from "node:assert/strict";
import { test } from "node:test";
import { linkIn } from "../../src/jobs/pasted-link.ts";

const JOB = "https://jobs.example.com/12?id=1&src=2#apply";

void test("a copied link is taken as it is", () => {
  assert.equal(linkIn(JOB), JOB);
  assert.equal(linkIn(`  ${JOB}\n`), JOB);
  assert.equal(linkIn("HTTP://jobs.example.com/12"), "HTTP://jobs.example.com/12");
});

void test("only the link is taken from a text that has one", () => {
  assert.equal(linkIn(`Look at this job: ${JOB}\nIt fits you.`), JOB);
  assert.equal(linkIn(`انظر إلى هذه الوظيفة ${JOB}، تناسبك`), JOB);
  assert.equal(linkIn(`The first (${JOB}). The second https://jobs.example.com/13`), JOB);
  assert.equal(linkIn(`“${JOB}”`), JOB);
});

void test("a bracket that is part of the link stays", () => {
  const link = "https://jobs.example.com/designer_(remote)";
  assert.equal(linkIn(link), link);
  assert.equal(linkIn(`(${link})`), link);
});

void test("a text without a link gives none", () => {
  for (const text of ["", "Rana Example, 12 Sample Street", "jobs.example.com/12", "https://"])
    assert.equal(linkIn(text), undefined);
});
