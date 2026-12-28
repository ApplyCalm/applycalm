import assert from "node:assert/strict";
import { test } from "node:test";
import { CHOSEN_MAX as PHONES_MOST } from "../../../mobile/src/finds/ticks.ts";
import { CHOSEN_MAX } from "../../src/shared/find-jobs.ts";

void test("the phone offers as many ticks as the computer starts with one yes", () => {
  assert.equal(PHONES_MOST, CHOSEN_MAX);
});
