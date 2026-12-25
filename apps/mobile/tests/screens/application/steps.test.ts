import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { stepsOf } from "../../../src/screens/application/steps.ts";
import { ANSWERED } from "../../jobs/open-here.ts";

const statesAt = (step: NonNullable<PhoneJob["step"]>) =>
  stepsOf({ ...ANSWERED, step })?.map(({ state }) => state);

void test("the four steps stand in the order the agent takes them", () => {
  deepEqual(
    stepsOf({ ...ANSWERED, step: "site" })?.map(({ step }) => step),
    ["site", "cv", "form", "submit"],
  );
});

void test("the steps before the one the computer names are done, and Submit never is", () => {
  deepEqual(statesAt("site"), ["now", "later", "later", "later"]);
  deepEqual(statesAt("cv"), ["done", "now", "later", "later"]);
  deepEqual(statesAt("form"), ["done", "done", "now", "later"]);
  deepEqual(statesAt("submit"), ["done", "done", "done", "now"]);
});

void test("no steps show where the computer names none, whatever else it says", () => {
  equal(stepsOf(ANSWERED), undefined);
  const history = [{ what: "siteConfirmed", at: "2026-12-25T09:00:00.000Z" }];
  equal(stepsOf({ ...ANSWERED, cvSaved: true, waits: "ready", history }), undefined);
});
