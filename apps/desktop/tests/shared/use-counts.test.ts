import assert from "node:assert/strict";
import { test } from "node:test";
import { Tool } from "@applycalm/server-contract/counts";
import { PROVIDER_IDS } from "../../src/shared/providers.ts";

void test("the server's counts know every AI tool of the app, and no other", () => {
  assert.deepEqual([...Tool.literals].toSorted(), [...PROVIDER_IDS].toSorted());
});
