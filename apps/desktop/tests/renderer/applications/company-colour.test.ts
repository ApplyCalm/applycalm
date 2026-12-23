import assert from "node:assert/strict";
import { test } from "node:test";
import { companyColour } from "../../../src/renderer/applications/company-colour.ts";
import { ACCOUNT_COLOURS } from "../../../src/shared/settings.ts";

void test("a company keeps one colour, whatever the case and the spaces of its name", () => {
  assert.equal(companyColour("Acme Robotics"), companyColour("  acme  robotics "));
  assert.equal(companyColour("شركة النيل"), companyColour("شركة النيل"));
});

void test("a list of companies uses every colour", () => {
  const names = Array.from({ length: 80 }, (_, at) => `Company ${String(at)}`);
  assert.deepEqual(
    [...new Set(names.map(companyColour))].toSorted(),
    [...ACCOUNT_COLOURS].toSorted(),
  );
});

void test("a company with no name has a colour too", () => {
  assert.ok(ACCOUNT_COLOURS.includes(companyColour("")));
});
