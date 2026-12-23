import assert from "node:assert/strict";
import { test } from "node:test";
import { planOf } from "../../src/shared/codex-plan.ts";

void test("a plan Codex names gets ApplyCalm's own name, an unknown one is another plan, and none is null", () => {
  assert.equal(planOf("plus"), "plus");
  assert.equal(planOf("prolite"), "proLite");
  assert.equal(planOf("team"), "business");
  assert.equal(planOf("enterprise_cbp_usage_based"), "enterprise");
  assert.equal(planOf("a plan of next year"), "other");
  assert.equal(planOf(null), null);
});
