// A press waits only as long as the computer asks what it answers. That the computer takes each is in
// the desktop's phone-press.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { arrived, type Press, stillWaits } from "../../src/phone-side/press.ts";
import { ANSWER, ANSWERED, JOB } from "./open-here.ts";

const application = "7";
const REVISION = "a".repeat(64);
const ASKED = "2026-12-24T09:00:00.000Z";
const FIT = { proposed: "1", reasons: [], strengths: [], gaps: [], language: "ar", cvs: [] };
const CHANGES = { revision: REVISION, language: "en", sections: [], off: [] };
const site = { address: "https://jobs.example/7", domain: "jobs.example", asked: ASKED };
const retry = { searchModel: null };
const ask = { application, revision: REVISION, dropped: [1] };

void test("a blank choice can only be sent again while the same voluntary question waits", () => {
  const press: Press = { name: "answerQuestion", input: { application, number: 3, blank: true } };
  const questions: typeof JOB.questions = JOB.questions.map((one) => ({
    ...one,
    optionalDemographic: true,
  }));
  assert.ok(stillWaits(press, { ...JOB, questions }));
  assert.equal(stillWaits(press, JOB), false);
  assert.equal(stillWaits(press, ANSWERED), false);
});

const PRESSES: readonly (readonly [Press, typeof JOB, typeof JOB])[] = [
  [ANSWER, JOB, ANSWERED],
  [
    { name: "answerQuestion", input: { application, number: 3, save: false, choice: "no" } },
    JOB,
    { ...JOB, questions: JOB.questions.map((one) => ({ ...one, number: 4 })) },
  ],
  [
    { name: "moveApplication", input: { application, status: "applied" } },
    { ...JOB, maybeSent: { site: "jobs.example" } },
    JOB,
  ],
  [
    {
      name: "answerSite",
      input: { application, domain: site.domain, asked: ASKED, confirmed: true },
    },
    { ...JOB, site },
    { ...JOB, site: { ...site, asked: "2026-12-24T09:05:00.000Z" } },
  ],
  [
    { name: "chooseCv", input: { application, cv: "1", language: "ar" } },
    { ...JOB, fit: FIT },
    JOB,
  ],
  [
    { name: "approveCv", input: { application, revision: REVISION, kept: [0, 2], own: false } },
    { ...JOB, cvChanges: CHANGES },
    { ...JOB, cvChanges: { ...CHANGES, revision: "b".repeat(64) } },
  ],
  [
    { name: "keepCvSwitches", input: { application, revision: REVISION, dropped: [1, 0] } },
    { ...JOB, cvChanges: { ...CHANGES, off: [1] } },
    { ...JOB, cvChanges: { ...CHANGES, off: [0, 1] } },
  ],
  [{ name: "tryJobAgain", input: { application, searchModel: null } }, { ...JOB, retry }, JOB],
  [{ name: "stopJob", input: { application, turnId: 4 } }, ANSWERED, { ...ANSWERED, turn: 5 }],
  [
    { name: "stopJob", input: { application, inLine: true } },
    { ...ANSWERED, turn: null, inLine: true },
    ANSWERED,
  ],
  [
    { name: "startWaiting", input: application },
    { ...ANSWERED, turn: null, inLine: true },
    ANSWERED,
  ],
  [
    { name: "moveApplication", input: { application, status: "applied" } },
    { ...JOB, questions: [], waits: "ready" },
    { ...JOB, questions: [], waits: null },
  ],
];

for (const [press, before, after] of PRESSES)
  void test(`${press.name} waits only as long as the computer asks for it`, () => {
    assert.deepEqual([stillWaits(press, before), stillWaits(press, after)], [true, false]);
  });

void test("comments arrived once the computer holds each, with the switches sent with them", () => {
  const comments = [
    { index: 0, text: "Shorter." },
    { index: 2, text: "Name the city." },
  ];
  const came = (held?: typeof comments, off: readonly number[] = [1]) => {
    const cvChanges = { ...CHANGES, off, ...(held ? { comments: held } : {}) };
    return arrived({ ...ask, comments }, { ...JOB, cvChanges });
  };
  assert.equal(came(comments.toReversed()), true);
  // Comments sent earlier were waiting there already.
  assert.equal(came(comments.slice(1)), false);
  assert.equal(came(comments.map((one) => ({ ...one, text: "Longer." }))), false);
  // The same words written at the computer come with its own switches.
  assert.equal(came(comments, []), false);
  // A computer from before this does not say which it holds.
  assert.equal(came(), false);
  assert.equal(arrived({ ...ask, comments }, JOB), false);
});
