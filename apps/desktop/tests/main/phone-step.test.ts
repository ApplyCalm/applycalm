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

const KNOWN: Known = {
  route: "employer_site",
  waits: null,
  made: undefined,
  cvSaved: false,
  siteTaken: false,
};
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

void test("a yes to the site that the person took back leaves the site to confirm again", () => {
  const taken = { cvSaved: true, siteTaken: true };
  assert.equal(stepOf([SITE, YES, FIT], taken), "site");
  assert.equal(stepOf([SITE, YES, FIT, FRAME, YES], taken), "site");
  assert.equal(stepOf([SITE, YES, FIT, READY], { ...taken, waits: "ready" }), "submit");
  assert.equal(stepOf([FIT], { ...taken, route: "email" }), undefined);
});

void test("no step is told where the application does not take them", () => {
  assert.equal(stepOf([FIT], { route: "email", cvSaved: true }), undefined);
  assert.equal(stepOf([FIT], { route: "email", waits: "ready", made: "email" }), undefined);
  // The person applies on the board by hand, so no site is asked about at any time.
  for (const events of [[], [FIT]])
    assert.equal(stepOf(events, { route: "board_only" }), undefined);
  // They said no to the board's own form, which leaves them the same way.
  const refused = [{ ...SITE, board: true } as const, NO, FIT];
  assert.equal(stepOf(refused, { route: "board_only" }), undefined);
  assert.equal(stepOf(refused, { route: "board_only", waits: "ready", made: "pack" }), undefined);
});

void test("no step is told once the person fills a government portal by hand", () => {
  const portal = { ...SITE, portal: true } as const;
  assert.equal(stepOf([portal]), "site");
  assert.equal(stepOf([portal, NO, FIT]), undefined);
  assert.equal(stepOf([portal, NO, FIT], { route: "board_form", cvSaved: true }), undefined);
  assert.equal(stepOf([portal, NO, portal, YES]), "cv");
});

void test("a job board's own form takes the four steps", () => {
  const asked = { ...SITE, board: true } as const;
  assert.equal(stepOf([], { route: "board_form" }), "site");
  assert.equal(stepOf([asked, YES], { route: "board_form" }), "cv");
});

void test("after a no to the employer's site the agent looks for it again", () => {
  assert.equal(stepOf([SITE, NO], { route: null }), "site");
  assert.equal(stepOf([SITE, NO]), "site");
});
