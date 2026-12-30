// Every press of the phone app is one the schemas of the desktop's own calls take.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { CvAskSchema, CvSwitchesSchema } from "../../src/shared/cv-ask.ts";
import { CvPageSchema } from "../../src/shared/cv-page.ts";
import {
  ApplicationIdSchema,
  CvApprovalSchema,
  CvChoiceSchema,
  QuestionAnswerSchema,
  SiteAnswerSchema,
  RetrySchema,
} from "../../src/shared/job.ts";
import { StopJobSchema } from "../../src/shared/stop-job.ts";
import { CV_PAGES_MAX } from "@applycalm/core/phone-link/job";
import { COMMENT_MAX } from "../../../mobile/src/jobs/cv-review.ts";
import { ANSWER_MAX, type Press } from "../../../mobile/src/jobs/press.ts";

const application = "7";
const REVISION = "a".repeat(64);
const ASKED = "2026-12-24T09:00:00.000Z";
const ask = { application, revision: REVISION, dropped: [1] };

const PRESSES: readonly (readonly [Press, Schema.Top])[] = [
  [
    { name: "answerQuestion", input: { application, number: 3, blank: true } },
    QuestionAnswerSchema,
  ],
  [
    { name: "answerQuestion", input: { application, number: 3, save: true, text: "The gardens." } },
    QuestionAnswerSchema,
  ],
  [
    { name: "answerQuestion", input: { application, number: 3, save: false, choice: "no" } },
    QuestionAnswerSchema,
  ],
  [
    {
      name: "answerSite",
      input: { application, domain: "jobs.example", asked: ASKED, confirmed: true },
    },
    SiteAnswerSchema,
  ],
  [{ name: "chooseCv", input: { application, cv: "1", language: "ar" } }, CvChoiceSchema],
  [{ name: "skipJob", input: application }, ApplicationIdSchema],
  [
    { name: "approveCv", input: { application, revision: REVISION, kept: [0, 2], own: false } },
    CvApprovalSchema,
  ],
  [
    { name: "askCvChanges", input: { ...ask, comments: [{ index: 0, text: "Shorter." }] } },
    CvAskSchema,
  ],
  [{ name: "keepCvSwitches", input: ask }, CvSwitchesSchema],
  [{ name: "tryJobAgain", input: { application, searchModel: null } }, RetrySchema],
  [{ name: "stopJob", input: { application, turnId: 4 } }, StopJobSchema],
];

void test("the computer takes every press of the phone", () => {
  for (const [press, schema] of PRESSES) assert.ok(Schema.is(schema)(press.input), press.name);
});

const answer = (length: number) => ({
  application,
  number: 3,
  save: false,
  text: "a".repeat(length),
});

const page = (at: number) => ({ application, revision: REVISION, kept: [0], own: false, page: at });

void test("the computer takes the look at each page the phone can show, and no more", () => {
  const taken = Schema.is(CvPageSchema);
  assert.deepEqual(
    [0, 1, CV_PAGES_MAX, CV_PAGES_MAX + 1, 1.5].map((at) => taken(page(at))),
    [false, true, true, false, false],
  );
});

const comments = (length: number) => ({
  ...ask,
  comments: [{ index: 0, text: "a".repeat(length) }],
});

void test("the phone takes no longer comment than the computer does", () => {
  const taken = Schema.is(CvAskSchema);
  assert.equal(taken(comments(COMMENT_MAX)), true);
  assert.equal(taken(comments(COMMENT_MAX + 1)), false);
});

void test("the phone takes no longer answer than the computer does", () => {
  const taken = Schema.is(QuestionAnswerSchema);
  assert.equal(taken(answer(ANSWER_MAX)), true);
  assert.equal(taken(answer(ANSWER_MAX + 1)), false);
});
