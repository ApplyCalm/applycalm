import assert from "node:assert/strict";
import { test } from "node:test";
import { kestrelRun } from "../../../../src/renderer/preview/data/kestrel-run.ts";

void test("the preview draws a state of Kestrel's run by its name, and no other", () => {
  assert.equal(kestrelRun("reading")?.application.agentReads, true);
  assert.equal(kestrelRun("toString"), undefined);
  assert.equal(kestrelRun("missing"), undefined);
});
