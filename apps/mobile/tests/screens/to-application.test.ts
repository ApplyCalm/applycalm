// What the navigator is told as the person comes to an application.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toApplication } from "../../src/screens/to-application.ts";

const TABS = { key: "tabs", name: "tabs" };
const A = { key: "a", name: "application", params: { application: "7" } };

void test("the stack of the whole app shows the application on top", () => {
  const { type, target, payload } = toApplication("8")({ key: "root", routes: [TABS, A] });
  assert.deepEqual([type, target], ["RESET", "root"]);
  assert.equal(payload.index, 2);
  assert.deepEqual(payload.routes.at(-1), { name: "application", params: { application: "8" } });
});

void test("the one that the person is done with leaves the stack", () => {
  const { payload } = toApplication("8", "7")({ key: "root", routes: [TABS, A] });
  assert.deepEqual([payload.index, payload.routes.length], [1, 2]);
});
