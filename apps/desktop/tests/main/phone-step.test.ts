// Which of the four steps a phone shows an application at. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Known, phoneStep } from "../../src/main/phone-step.ts";
import type { FeedEvent } from "../../src/shared/job.ts";

const at = "2026-12-25T09:00:00.000Z";
const domain = "jobs.example.com";
const SITE = { kind: "site", address: `https://${domain}/7`, domain, at } as const;
const YES = { kind: "siteAnswer", confirmed: true, at } as const;
const NO = { kind: "siteAnswer", confirmed: false, at } as const;
const FRAME = { ...SITE, framed: true } as const;
const FIT = { kind: "fit", cv: 1, reasons: [], at } as const;
const READY = { kind: "handoff", reason: "ready_to_submit", message: "Read it.", at } as const;
const COMMENTS = { kind: "tailorAsked", comments: [], dropped: [], at } as const;

const KNOWN: Known = { route: "site", waits: null, made: undefined, cvSaved: false };
const stepOf = (events: readonly FeedEvent[], known: Partial<Known> = {}) =>
  phoneStep(events, { ...KNOWN, ...known });

void test("an application goes from its site to the CV, the form and Submit", () => {
  assert.equal(stepOf([], { route: null }), "site");
  assert.equal(stepOf([SITE]), "site");
  assert.equal(stepOf([SITE, YES]), "cv");
  assert.equal(stepOf([SITE, YES, FIT], { waits: "cvChanges" }), "cv");
  assert.equal(stepOf([SITE, YES, FIT], { cvSaved: true }), "form");
  assert.equal(stepOf([SITE, YES, FIT, READY], { cvSaved: true, waits: "ready" }), "submit");
});

void test("the site stays confirmed however much came after it", () => {
  const rounds = Array.from({ length: 12 }, () => COMMENTS);
  assert.equal(stepOf([SITE, YES, FIT, ...rounds]), "cv");
});

void test("a form that was ready and needs work again is back at the form", () => {
  assert.equal(stepOf([SITE, YES, FIT, READY], { cvSaved: true }), "form");
  assert.equal(stepOf([SITE, YES, FIT, READY], { cvSaved: true, waits: "form" }), "form");
});

void test("another site to confirm is the step in hand, and a frame of the form is not", () => {
  assert.equal(stepOf([SITE, YES, FIT, SITE], { cvSaved: true, waits: "site" }), "site");
  for (const answered of [[FRAME], [FRAME, NO], [FRAME, YES]])
    assert.equal(stepOf([SITE, YES, FIT, ...answered], { cvSaved: true }), "form");
});

void test("no step is told where the application does not take them", () => {
  assert.equal(stepOf([FIT], { route: "email", cvSaved: true }), undefined);
  assert.equal(stepOf([FIT], { route: "email", waits: "ready", made: "email" }), undefined);
  // The person said no to the board's own form, so they apply there by hand.
  const refused = [{ ...SITE, board: true } as const, NO, FIT];
  assert.equal(stepOf(refused, { route: "board" }), undefined);
  assert.equal(stepOf(refused, { route: "board", waits: "ready", made: "pack" }), undefined);
  // Work on the CV with no site asked about.
  assert.equal(stepOf([FIT], { route: "board" }), undefined);
});
