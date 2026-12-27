// Which page the button of "No page open" opens (Next 890): the job's, or its form's once the person
// said yes to the site, and never one under the agent.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type JobPages, nextPage } from "../../../src/renderer/workspace/next-page.ts";

const IDLE: JobPages = { job: true, form: false, busy: false };

void test("the job's page opens until the form is the next step, which opens in the first tab alone", () => {
  for (const first of [true, false]) assert.equal(nextPage(IDLE, first), "job");
  assert.equal(nextPage({ ...IDLE, form: true }, true), "form");
  // It would load over what the person began in the first tab, which is not the one on show.
  assert.equal(nextPage({ ...IDLE, form: true }, false), "job");
});

void test("while the agent works or the application waits, only a tab of the person's own opens the job", () => {
  const busy = { ...IDLE, form: true, busy: true };
  assert.equal(nextPage(busy, true), undefined);
  assert.equal(nextPage(busy, false), "job");
});

void test("with no job yet there is nothing to open", () => {
  assert.equal(nextPage(undefined, true), undefined);
  assert.equal(nextPage({ ...IDLE, job: false }, false), undefined);
});
