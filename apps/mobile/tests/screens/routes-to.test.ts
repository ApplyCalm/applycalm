// The screen of an application is open once at most, so what was typed there is in one place.
import assert from "node:assert/strict";
import { test } from "node:test";
import { routesTo } from "../../src/screens/routes-to.ts";

const route = (name: string, application?: string) => ({
  key: `${name} ${application ?? ""}`,
  name,
  ...(application === undefined ? {} : { params: { application } }),
});
const TABS = route("tabs");
const FORM = route("cvEdit");
const A = route("application", "7");
const B = route("application", "8");
const NEW = { name: "application", params: { application: "8" } };

void test("one that is not open comes over what is", () => {
  assert.deepEqual(routesTo([TABS, FORM], "8"), [TABS, FORM, NEW]);
  assert.deepEqual(routesTo([TABS, A], "8"), [TABS, A, NEW]);
});

void test("one that lies under another screen comes up as it was", () => {
  assert.deepEqual(routesTo([TABS, B, A], "8"), [TABS, A, B]);
  assert.deepEqual(routesTo([TABS, B, FORM], "8"), [TABS, FORM, B]);
});

void test("the pages it opened go, as they would lie under it without a way back to it", () => {
  const live = route("live", "8");
  assert.deepEqual(routesTo([TABS, B, live, A], "8"), [TABS, A, B]);
  assert.deepEqual(routesTo([TABS, B, route("languages", "8")], "8"), [TABS, B]);
});

void test("the next one takes the place of the one the person is done with", () => {
  assert.deepEqual(routesTo([TABS, A], "8", "7"), [TABS, NEW]);
  assert.deepEqual(routesTo([TABS, A, route("live", "7")], "8", "7"), [TABS, NEW]);
  assert.deepEqual(routesTo([TABS, B, FORM, A], "8", "7"), [TABS, FORM, B]);
});
