// Where the CV of an application stands, as its runs say (docs/T3_FEATURES.md §2).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  askedNothing,
  cvStep,
  formOver,
  maybeSentIn,
  onThisForm,
  readyStands,
  sinceCard,
} from "../src/page-waits.ts";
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

const ended = (events: readonly RunEvent[]) => ({ state: "ended", events });

void test("a turn that ended with words alone asked for nothing, and one that left a card did", () => {
  const said: RunEvent = { kind: "agent", text: "I opened the posting.", at };
  assert.equal(askedNothing([ended([said])]), true);
  assert.equal(askedNothing([ended([])]), true);
  // A problem the agent tells of waits on no one.
  const met: RunEvent = { kind: "toolProblem", tool: "ac_browser_act", problem: "failed", at };
  assert.equal(askedNothing([ended([said, met])]), true);
  assert.equal(askedNothing([]), false);
  for (const state of ["working", "failed"])
    assert.equal(askedNothing([{ state, events: [said] }]), false);
  assert.equal(askedNothing([{ ...ended([said]), hidden: 1 }]), false);
  assert.equal(askedNothing([ended([said, fit])]), false);
  // At a sign-in the page stays the person's until a later turn got past it.
  const signIn: RunEvent = { kind: "handoff", reason: "login_required", message: "Sign in.", at };
  assert.equal(askedNothing([ended([signIn])]), false);
  assert.equal(askedNothing([ended([signIn]), ended([said])]), false);
});

void test("a form Send it let go may have been sent until its end says that it never went", () => {
  const letGo: RunEvent = { kind: "heldLetGo", form: "4f0c", at };
  const end = (sent: boolean): RunEvent => ({ kind: "heldEnded", form: "4f0c", sent, at });
  assert.equal(maybeSentIn([letGo]), true);
  assert.equal(maybeSentIn([letGo, end(true)]), true);
  assert.equal(maybeSentIn([letGo, end(false)]), false);
  assert.equal(maybeSentIn([letGo, { ...end(false), kind: "heldEnded", noAnswer: true }]), true);
  assert.equal(maybeSentIn([{ ...letGo, kind: "heldLetGo", notApplication: true }]), false);
  const maybe: RunEvent = { kind: "maybeSent", site: "orchard.example", at };
  assert.equal(maybeSentIn([maybe]), true);
  assert.equal(maybeSentIn([fit]), false);
});

void test("the form that stands now is the one filled since the last page of it was gone", () => {
  const filled = (field: string): RunEvent => ({ kind: "filled", field, from: "profile", at });
  const gone: RunEvent = { kind: "formGone", at };
  const cut: RunEvent = { kind: "ended", reason: "stopped", cutOff: "agent", at };
  const stopped: RunEvent = { kind: "ended", reason: "stopped", at };
  const [before, after] = [filled("First name"), filled("Email")];
  assert.deepEqual(onThisForm([before, after]), [before, after]);
  assert.deepEqual(onThisForm([before, gone, after]), [after]);
  assert.deepEqual(onThisForm([before, cut, after]), [after], "the app closed on that turn");
  assert.deepEqual(onThisForm([before, stopped, after]), [before, stopped, after]);
});

void test("a no to the form's site leaves it ready no more, and a no to a frame does not", () => {
  const site: RunEvent = {
    kind: "site",
    address: "https://jobs.orchard.example/apply",
    domain: "jobs.orchard.example",
    at,
  };
  const ready: RunEvent = { kind: "handoff", reason: "ready_to_submit", message: "Read it.", at };
  const answer = (confirmed: boolean): RunEvent => ({ kind: "siteAnswer", confirmed, at });
  const frame: RunEvent = { ...site, kind: "site", framed: true };
  assert.equal(readyStands([{ events: [ready, site, answer(true)] }]), true);
  assert.equal(readyStands([{ events: [ready, site, answer(false)] }]), false);
  assert.equal(readyStands([{ events: [frame, answer(false), ready] }]), true);
  const noted: RunEvent = { kind: "formGone", at };
  for (const [since, over] of [
    [[], false],
    [[noted], true],
    [[site, answer(true)], false],
    [[site, answer(false)], true],
    [[frame, answer(false)], false],
  ] as const)
    assert.equal(formOver(since), over);
});

void test("a form the person said did not arrive counts as sent no more", () => {
  const maybe: RunEvent = { kind: "maybeSent", site: "orchard.example", at };
  assert.equal(maybeSentIn([{ ...maybe, kind: "maybeSent", notArrived: true }]), false);
});
