import assert from "node:assert/strict";
import { test } from "node:test";
import { choiceOf, type Fit, sameFit } from "../../src/phone-side/fit-choice.ts";

const cv = (id: string) => ({ id, name: "Support", language: "en", title: "Support engineer" });
const FIT: Fit = {
  proposed: "2",
  reasons: ["It leads with support work"],
  strengths: [],
  gaps: [],
  language: "de",
  cvs: [cv("1"), cv("2")],
};

void test("the proposed CV and the posting's language stand until the person picks others", () => {
  assert.deepEqual(choiceOf(FIT, {}), { cv: "2", language: "de" });
  assert.deepEqual(choiceOf(FIT, { cv: "1" }), { cv: "1", language: "de" });
  assert.deepEqual(choiceOf(FIT, { language: "ar" }), { cv: "2", language: "ar" });
});

void test("a CV the person removed on the computer is no choice", () => {
  const left = { ...FIT, cvs: [cv("1")] };
  assert.equal(choiceOf(left, {}).cv, undefined);
  assert.equal(choiceOf(left, { cv: "1" }).cv, "1");
  const remaining = { ...FIT, cvs: [cv("2")] };
  assert.equal(choiceOf(remaining, { cv: "1" }).cv, undefined);
  assert.equal(choiceOf(remaining, { cv: "2" }).cv, "2");
});

void test("what the person picked stands only for the same proposal", () => {
  assert.equal(sameFit(FIT, { ...FIT, cvs: [] }), true);
  for (const other of [{ proposed: "1" }, { language: "fr" }, { reasons: ["Another"] }])
    assert.equal(sameFit(FIT, { ...FIT, ...other }), false);
  assert.equal(sameFit(FIT, null), false);
});
