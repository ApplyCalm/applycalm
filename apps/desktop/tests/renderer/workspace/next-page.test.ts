// Which page the button of "No page open" opens (Next 890): the job's, or its form's once the person
// said yes to the site, and never one under the agent.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type JobPages, nextPage } from "../../../src/renderer/workspace/next-page.ts";

// Made-up data only (AGENTS.md, rule 8).
const JOB = "https://orchard-lane.example/jobs/1";
const IDLE: JobPages = { job: JOB, form: false, busy: false };

void test("the job's page opens until the form is the next step", () => {
  for (const first of [true, false]) {
    assert.deepEqual(nextPage(IDLE, first), { job: JOB });
    assert.equal(nextPage({ ...IDLE, form: true }, first), "form");
  }
});

void test("while the agent works or the application waits, only a tab of the person's own opens the job", () => {
  const busy = { ...IDLE, form: true, busy: true };
  assert.equal(nextPage(busy, true), undefined);
  assert.deepEqual(nextPage(busy, false), { job: JOB });
});

void test("with no job yet there is nothing to open", () => {
  assert.equal(nextPage(undefined, true), undefined);
  assert.equal(nextPage({ ...IDLE, job: undefined }, false), undefined);
});
