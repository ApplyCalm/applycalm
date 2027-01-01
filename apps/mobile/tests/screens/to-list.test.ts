// A tap on the lock screen that shows the list of what waits.
import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { toList, toTab } from "../../src/screens/to-list.ts";

const stack = (...names: readonly string[]) => ({
  key: "stack",
  routes: names.map((name) => ({ key: name, name })),
});

void test("it closes what lies over the list, which keeps its own answers", () => {
  deepEqual(toList(stack("tabs", "application", "live"), [7]), {
    type: "POP_TO",
    payload: { name: "tabs", params: { screen: "needsYouTab" } },
    target: "stack",
  });
});

void test("it shows all applications once the phone knows that nothing waits", () => {
  const shown = [[], [7], undefined].map(
    (waiting) => toList(stack("tabs"), waiting)?.payload.params.screen,
  );
  deepEqual(shown, ["applicationsTab", "needsYouTab", "needsYouTab"]);
});

void test("it leaves a page alone that holds what the person has not saved", () => {
  for (const page of ["prepareJobs", "cvEdit", "profileForm"]) {
    equal(toList(stack("tabs", page), []), undefined);
    equal(toList(stack("tabs", page, "application"), []), undefined);
  }
});

void test("checking CV files from the profile never closes an unsaved form", () => {
  deepEqual(toTab(stack("tabs", "profile"), "cvsTab"), {
    type: "POP_TO",
    payload: { name: "tabs", params: { screen: "cvsTab" } },
    target: "stack",
  });
  equal(toTab(stack("tabs", "cvEdit", "profile"), "cvsTab"), undefined);
});
