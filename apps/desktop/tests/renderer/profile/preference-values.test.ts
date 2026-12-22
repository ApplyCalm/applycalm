import assert from "node:assert/strict";
import { test } from "node:test";
import { currencyChoices, currencyName } from "../../../src/renderer/profile/currencies.ts";
import { readPreferences } from "../../../src/renderer/profile/preference-values.ts";

const form = (fields: Record<string, string>) => (name: string) => fields[name] ?? "";

void test("the form keeps one role and one place for each line, and a salary with its currency", () => {
  const read = readPreferences(
    form({
      roles: "Support engineer\n Help writer \n",
      places: "Alexandria",
      remote: "on",
      salaryLow: "30,000",
      salaryHigh: "٤٢٬٠٠٠",
      currency: "EGP",
      salaryPer: "month",
    }),
  );
  assert.deepEqual(read, {
    input: {
      roles: ["Support engineer", "Help writer"],
      places: ["Alexandria"],
      remote: true,
      salary: { low: 30_000, high: 42_000, currency: "EGP", per: "month" },
    },
  });
});

void test("every preference may be left out, and a currency alone is no salary", () => {
  assert.deepEqual(readPreferences(form({ currency: "EGP", salaryPer: "year" })), {
    input: { roles: [], places: [], remote: false },
  });
});

void test("a salary with one end keeps that end", () => {
  assert.deepEqual(readPreferences(form({ salaryHigh: "50 000", currency: "GBP" })), {
    input: {
      roles: [],
      places: [],
      remote: false,
      salary: { high: 50_000, currency: "GBP", per: "year" },
    },
  });
});

void test("an amount that is no whole number, an order turned round and a missing currency are named", () => {
  assert.deepEqual(readPreferences(form({ salaryLow: "45k", salaryHigh: "1.5" })), {
    problems: { salaryLow: "amount", salaryHigh: "amount", currency: "currency" },
  });
  assert.deepEqual(
    readPreferences(form({ salaryLow: "50000", salaryHigh: "9000", currency: "GBP" })),
    { problems: { salaryHigh: "tooLow" } },
  );
});

const low = (text: string) => readPreferences(form({ salaryLow: text, currency: "EUR" }));
const salary = (amount: number) => ({
  input: {
    roles: [],
    places: [],
    remote: false,
    salary: { low: amount, currency: "EUR", per: "year" },
  },
});

void test("a comma parts thousands, in either script, and never stands for a decimal point", () => {
  assert.deepEqual(low("٣٠،٠٠٠"), salary(30_000));
  assert.deepEqual(low("12,00,000"), salary(1_200_000));
  assert.deepEqual(low(" 1 250 000 "), salary(1_250_000));
  for (const text of ["3500,00", "1,5", "30,00", ",500"])
    assert.deepEqual(low(text), { problems: { salaryLow: "amount" } });
});

void test("a role or place too long to keep, or too many of them, is named", () => {
  const long = "a".repeat(201);
  const many = Array.from({ length: 51 }, (_, at) => `Town ${at}`).join("\n");
  assert.deepEqual(readPreferences(form({ roles: `Editor\n${long}`, places: many })), {
    problems: { roles: "lines", places: "lines" },
  });
});

void test("a currency is found by its name or its code, once each", () => {
  assert.equal(currencyName("EGP", "en"), "Egyptian Pound (EGP)");
  for (const language of ["en", "ar"] as const) {
    const choices = currencyChoices(language);
    assert.equal(new Set(choices.map(({ label }) => label)).size, choices.length);
    for (const { value, label } of choices) assert.ok(label.includes(value));
  }
});
