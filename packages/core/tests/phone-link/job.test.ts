// The short view of an application, as a computer sends it. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { PhoneJob } from "../../src/phone-link/job.ts";

const AT = "2027-01-01T09:00:00.000Z";
const JOB: PhoneJob = {
  application: "7",
  company: "Harbour Lane Books",
  role: "Shop manager",
  waits: "agent",
  busy: false,
  turn: null,
  retry: null,
  questions: [],
  site: null,
  fit: null,
  cvChanges: null,
  ended: { reason: "usageLimit", resetsAt: AT },
  cvSaved: false,
  history: [{ what: "readJob", at: AT }],
};
const isJob = Schema.is(PhoneJob);

// Each app writes these times out for the person, and a text that is no time ends the whole page.
void test("a time that is none is refused, and no page has to show it", () => {
  assert.equal(isJob(JOB), true);
  assert.equal(isJob({ ...JOB, ended: { reason: "usageLimit", resetsAt: "soon" } }), false);
  const site = { address: "https://jobs.example.com/7", domain: "example.com", asked: AT };
  assert.equal(isJob({ ...JOB, site }), true);
  assert.equal(isJob({ ...JOB, site: { ...site, asked: "soon" } }), false);
  assert.equal(isJob({ ...JOB, history: [{ what: "readJob", at: "soon" }] }), false);
});
