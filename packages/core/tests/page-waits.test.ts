// Where the CV of an application stands, as its runs say (docs/T3_FEATURES.md §2).
import assert from "node:assert/strict";
import { test } from "node:test";
import { cvStep, sinceCard } from "../src/page-waits.ts";
import type { RunEvent } from "../src/run-events.ts";

const at = "2026-12-25T08:00:00.000Z";
const fit: RunEvent = { kind: "fit", cv: 1, reasons: [], at };
const choice = (cv: number): RunEvent => ({ kind: "cvChoice", cv, at });
const tailor = (cv: number): RunEvent => ({ kind: "tailor", cv, patches: [], at });
const approved: RunEvent = { kind: "tailorApproved", kept: [], file: "resume.pdf", at };

void test("another CV starts the changes over, across runs", () => {
  const runs = [
    { events: [fit, choice(1), tailor(1), approved] },
    { events: [fit, choice(2), tailor(2)] },
  ];
  assert.deepEqual(sinceCard(runs), [choice(2), tailor(2)]);
  assert.equal(cvStep(runs), "changes");
});

void test("changes with no CV card this build can read are still read, and no CV counts as proposed", () => {
  const runs = [{ events: [tailor(9)], hidden: 1 }];
  assert.deepEqual(sinceCard(runs), [tailor(9)]);
  assert.equal(cvStep(runs), "unproposed");
});
