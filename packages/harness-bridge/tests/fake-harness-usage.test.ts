import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { fakeHarness } from "../src/fake-harness.ts";

void test("a fake turn tells what it used, as a tool's own counts reach a turn", async () => {
  const used = [{ model: "sample", tokens: { input: 1, cacheRead: 2, cacheWrite: 3, output: 4 } }];
  const told: unknown[] = [];
  const turn = {
    cwd: "none",
    prompt: "",
    compactPrompt: "",
    task: "Sample",
    found: () => Promise.resolve(),
    usage: (now: unknown) => told.push(now),
  };
  await Effect.runPromise(fakeHarness([], { usage: used }).runSearch(turn));
  assert.deepEqual(told, [used]);
});
