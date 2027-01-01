import assert from "node:assert/strict";
import { test } from "node:test";
import { openedAt } from "../../src/shared/open-application.ts";

void test("a full reload leaves the person at no application, unless it opens one", () => {
  for (const hash of ["#settings", "#settings/browser", "#profile"])
    assert.deepEqual(openedAt(hash, false), { application: undefined, beside: false }, hash);
  assert.deepEqual(openedAt("#workspace/4", false), { application: 4, beside: false });
});
