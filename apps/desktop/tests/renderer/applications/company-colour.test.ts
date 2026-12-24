import assert from "node:assert/strict";
import { test } from "node:test";
import { companyColour as phones } from "../../../../mobile/src/company-colour.ts";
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

void test("a company has the same colour on the phone", () => {
  for (const name of [
    "Harbour Lane Books",
    " harbour  lane books",
    "مكتبة النيل",
    "Ångström",
    "𝒜",
    "",
  ])
    assert.equal(phones(name), companyColour(name), name);
});
