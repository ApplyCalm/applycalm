// What the salary's fields go on saying after a Save found problems and the person changed one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Amount, salaryProblems } from "../../../src/renderer/profile/salary-problems.ts";

const now = (salaryLow: string, salaryHigh: string, ...changed: Amount[]) => ({
  amounts: { salaryLow, salaryHigh },
  changed: new Set(changed),
});

void test("a wrong amount keeps its word while the other one changes, and loses it with its own", () => {
  const found = { salaryLow: "amount", salaryHigh: "amount" } as const;
  assert.deepEqual(salaryProblems(found, now("45k", "50000", "salaryHigh")), {
    salaryLow: "amount",
    salaryHigh: undefined,
    currency: undefined,
  });
  assert.equal(salaryProblems(found, now("45000", "50k", "salaryLow")).salaryLow, undefined);
});

void test("too low compares both amounts, so a change of either ends it", () => {
  const found = { salaryHigh: "tooLow" } as const;
  assert.equal(salaryProblems(found, now("42000", "30000")).salaryHigh, "tooLow");
  assert.equal(salaryProblems(found, now("20000", "30000", "salaryLow")).salaryHigh, undefined);
  assert.equal(salaryProblems(found, now("42000", "50000", "salaryHigh")).salaryHigh, undefined);
});

void test("a currency is asked for while an amount stands, and not once both are empty", () => {
  const found = { currency: "currency" } as const;
  assert.equal(salaryProblems(found, now("42000", "", "salaryHigh")).currency, "currency");
  assert.equal(salaryProblems(found, now(" ", "", "salaryLow")).currency, undefined);
});
