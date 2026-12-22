import assert from "node:assert/strict";
import { test } from "node:test";
import {
  preferenceFacts,
  type Preferences,
  preferencesOf,
  withPreferences,
} from "../src/preferences.ts";

// Made-up data only (AGENTS.md, rule 8).
const GIVEN: Preferences = {
  roles: ["Support engineer", "Help writer"],
  places: ["Alexandria", "Cairo"],
  remote: true,
  salary: { low: 30_000, high: 42_000, currency: "EGP", per: "month" },
};
const KEPT = {
  targetRoles: "Support engineer\nHelp writer",
  targetLocations: "Alexandria\nCairo",
  remote: "yes",
  salaryFrom: "30000",
  salaryTo: "42000",
  salaryCurrency: "EGP",
  salaryPer: "month",
};

void test("the agent reads each preference under a name that says what it is", () => {
  assert.deepEqual(withPreferences({}, GIVEN), KEPT);
  assert.deepEqual(preferencesOf(KEPT), GIVEN);
});

void test("a preference the person takes back is gone, and one of another name stays", () => {
  const next = { roles: ["Editor"], places: [], remote: false };
  const kept = withPreferences({ ...KEPT, shift: "nights" }, next);
  assert.deepEqual(kept, { shift: "nights", targetRoles: "Editor" });
  assert.deepEqual(preferencesOf(kept), next);
});

void test("a salary may have one end", () => {
  const given: Preferences = {
    roles: [],
    places: [],
    remote: false,
    salary: { low: 50_000, currency: "GBP", per: "year" },
  };
  assert.deepEqual(preferencesOf(withPreferences({}, given)), given);
});

void test("a profile with no preferences has none to show", () => {
  assert.equal(preferencesOf({}), undefined);
  assert.equal(preferencesOf({ shift: "nights" }), undefined);
});

void test("each role, place and amount is a fact, and a yes to remote work is not", () => {
  assert.deepEqual(preferenceFacts(KEPT), [
    "Support engineer",
    "Help writer",
    "Alexandria",
    "Cairo",
    "30000",
    "42000",
  ]);
});
