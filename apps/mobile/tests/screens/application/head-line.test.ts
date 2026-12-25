import { equal } from "node:assert/strict";
import { test } from "node:test";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { headLine } from "../../../src/screens/application/head-line.ts";
import { ANSWERED, CHANGES, JOB } from "../../jobs/open-here.ts";

const waiting = (waits: PhoneJob["waits"], more: Partial<PhoneJob> = {}) =>
  headLine({ ...ANSWERED, waits, ...more });
const lineOf = (index: number) => ({ text: `Line ${index}`, change: { index, sources: [] } });
const changing = (count: number) => ({
  ...CHANGES,
  sections: [{ heading: "Work", lines: Array.from({ length: count }, (_, at) => lineOf(at)) }],
});

void test("a question that only the computer answers is said under the name", () => {
  equal(waiting("question", { onComputer: true }), "question");
  // Those about the form keep their cards beside it.
  const { questions } = JOB;
  equal(
    waiting("question", { onComputer: true, questions: [...questions, ...questions] }),
    "question",
  );
});

void test("a question says itself in its card, and several are counted", () => {
  const { questions } = JOB;
  equal(waiting("question", { questions }), undefined);
  equal(waiting("question", { questions: [...questions, ...questions] }), "questions");
});

void test("the changes to the CV are counted where there is more than one", () => {
  equal(waiting("cvChanges", { cvChanges: changing(1), busy: false }), "cvChanges");
  equal(waiting("cvChanges", { cvChanges: changing(2), busy: false }), "changes");
});

void test("what has a card of its own right under the name is not said twice", () => {
  for (const waits of ["site", "fit", "ready", "form", "failed", null] as const)
    equal(waiting(waits), undefined);
  for (const waits of ["approval", "helper", "agent"] as const) equal(waiting(waits), waits);
});
