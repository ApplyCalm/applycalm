// A press waits only as long as the computer asks what it answers. That the computer takes each is in
// the desktop's phone-press.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Press, stillWaits } from "../../src/jobs/press.ts";
import { ANSWER, ANSWERED, JOB } from "./open-here.ts";

const application = "7";
const REVISION = "a".repeat(64);
const ASKED = "2026-12-24T09:00:00.000Z";
const FIT = { proposed: "1", reasons: [], strengths: [], gaps: [], language: "ar", cvs: [] };
const CHANGES = { revision: REVISION, language: "en", sections: [], off: [] };
const site = { address: "https://jobs.example/7", domain: "jobs.example", asked: ASKED };
const retry = { searchModel: null };
const ask = { application, revision: REVISION, dropped: [1] };

const PRESSES: readonly (readonly [Press, typeof JOB, typeof JOB])[] = [
  [ANSWER, JOB, ANSWERED],
  [
    { name: "answerQuestion", input: { application, number: 3, save: false, choice: "no" } },
    JOB,
    { ...JOB, questions: JOB.questions.map((one) => ({ ...one, number: 4 })) },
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
  [{ name: "skipJob", input: application }, { ...JOB, fit: FIT }, JOB],
  [
    { name: "approveCv", input: { application, revision: REVISION, kept: [0, 2], own: false } },
    { ...JOB, cvChanges: CHANGES },
    { ...JOB, cvChanges: { ...CHANGES, revision: "b".repeat(64) } },
  ],
  [
    { name: "askCvChanges", input: { ...ask, comments: [{ index: 0, text: "Shorter." }] } },
    { ...JOB, cvChanges: CHANGES },
    JOB,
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
];

for (const [press, before, after] of PRESSES)
  void test(`${press.name} waits only as long as the computer asks for it`, () => {
    assert.deepEqual([stillWaits(press, before), stillWaits(press, after)], [true, false]);
  });

void test("comments wait until the computer holds each of them, on the same CV", () => {
  const comments = [
    { index: 0, text: "Shorter." },
    { index: 2, text: "Name the city." },
  ];
  const press = { name: "askCvChanges", input: { ...ask, comments } } as const;
  const waits = (held?: typeof comments) => {
    const cvChanges = { ...CHANGES, asked: true, ...(held ? { comments: held } : {}) } as const;
    return stillWaits(press, { ...JOB, cvChanges });
  };
  assert.equal(waits(comments.toReversed()), false);
  // Comments sent earlier were waiting there already.
  assert.equal(waits(comments.slice(1)), true);
  assert.equal(waits(comments.map((one) => ({ ...one, text: "Longer." }))), true);
  // A computer from before this does not say which it holds.
  assert.equal(waits(), true);
});
