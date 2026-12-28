// What the person typed on a form of My profile when the computer has another version by then.
import assert from "node:assert/strict";
import { test } from "node:test";
import { draftOf, isChanged, onto, typing } from "../../src/profile/form-draft.ts";
import type { FormBase } from "../../src/profile/forms.ts";

const BASE: FormBase = {
  fields: { name: "Night map", text: "Drew it.", use: "on" },
  mark: "a",
  skills: [],
  there: new Map(),
};
const now = (fields: Record<string, string>): FormBase => ({
  ...BASE,
  fields: { ...BASE.fields, ...fields },
  mark: "b",
});

void test("a form nobody changed has nothing to save, and typing the same back leaves none", () => {
  assert.equal(isChanged(draftOf(BASE)), false);
  assert.equal(isChanged(typing(draftOf(BASE), { name: "Day map" })), true);
  assert.equal(isChanged(typing(draftOf(BASE), { name: "Night map" })), false);
});

void test("what only one side changed is taken, and a field both changed shows the computer's too", () => {
  const typed = typing(draftOf(BASE), { name: "Day map", use: "" });
  const next = onto(typed, now({ name: "Bus map", text: "Drew all of it." }));
  assert.deepEqual(next.fields, { name: "Day map", text: "Drew all of it.", use: "" });
  assert.deepEqual([next.theirs, next.clashed, next.base.mark], [{ name: "Bus map" }, true, "b"]);
});

void test("the computer's words stay beside a field through a second change of another one", () => {
  const typed = typing(draftOf(BASE), { name: "Day map" });
  const first = onto(typed, now({ name: "Bus map" }));
  const second = onto(first, now({ name: "Bus map", text: "New." }));
  assert.deepEqual([second.theirs, second.fields["text"]], [{ name: "Bus map" }, "New."]);
});

void test("a form that says what the computer has by now leaves nothing to choose", () => {
  const next = onto(typing(draftOf(BASE), { name: "Day map" }), now({ name: "Day map" }));
  assert.deepEqual([next.theirs, next.clashed, isChanged(next)], [{}, false, false]);
});

const JOB: FormBase = { ...BASE, fields: { role: "Guide", from: "2015", to: "2020", current: "" } };
const jobNow = (fields: Record<string, string>): FormBase => ({
  ...JOB,
  fields: { ...JOB.fields, ...fields },
  mark: "b",
});
const NOW_THERE = { to: "", current: "on" };

void test("a new last year there is shown when the person says that they still work there", () => {
  const next = onto(typing(draftOf(JOB), { current: "on" }), jobNow({ to: "2024" }));
  assert.deepEqual([next.fields["current"], next.theirs], ["on", { current: "2024" }]);
  assert.equal(next.clashed, true);
});

void test("a last year typed here stays when the computer says that the person still works there", () => {
  const next = onto(typing(draftOf(JOB), { to: "2021" }), jobNow(NOW_THERE));
  assert.deepEqual([next.fields["to"], next.fields["current"]], ["2021", ""]);
  assert.deepEqual(next.theirs, { current: "on" });
});

void test("a job's end is one fact: one side's change of it is taken whole", () => {
  const typed = typing(draftOf(JOB), { role: "Lead" });
  const next = onto(typed, jobNow(NOW_THERE));
  assert.deepEqual(next.fields, { role: "Lead", from: "2015", ...NOW_THERE });
  assert.deepEqual(next.theirs, {});
  // A year left in the field the switch hides says nothing.
  const same = onto(typing(draftOf(JOB), { current: "on" }), jobNow(NOW_THERE));
  assert.deepEqual([same.theirs, same.clashed], [{}, false]);
  assert.equal(isChanged(typing(draftOf(jobNow(NOW_THERE)), { to: "2020" })), false);
});

const PAY: FormBase = {
  ...BASE,
  fields: { roles: "", salaryLow: "30000", salaryHigh: "", currency: "GBP", salaryPer: "year" },
};
const payNow = (fields: Record<string, string>): FormBase => ({
  ...PAY,
  fields: { ...PAY.fields, ...fields },
  mark: "b",
});

void test("a salary is one fact, so no form holds one that nobody wrote", () => {
  const typed = typing(draftOf(PAY), { salaryLow: "40000" });
  const next = onto(typed, payNow({ currency: "EGP", salaryPer: "month" }));
  const { salaryLow, currency, salaryPer } = next.fields;
  assert.deepEqual([salaryLow, currency, salaryPer], ["40000", "GBP", "year"]);
  assert.deepEqual([Object.keys(next.theirs), next.clashed], [["salaryPer"], true]);
  // One the person did not touch comes whole from the computer.
  const other = onto(typing(draftOf(PAY), { roles: "Guide" }), payNow({ currency: "EGP" }));
  assert.deepEqual([other.fields["currency"], other.theirs], ["EGP", {}]);
  // A currency or a period with no amount is no salary.
  const none = { salaryLow: "", currency: "", salaryPer: "year" };
  assert.equal(isChanged(typing(draftOf(payNow(none)), { salaryPer: "month" })), false);
});
