// What Pi says each message used, in the shape its own files have.
import assert from "node:assert/strict";
import { test } from "node:test";
import { piUsage } from "../../src/pi/usage.ts";
import type { ModelUse } from "../../src/token-usage.ts";

/** Keeps each account of a turn's use, the last of which stands. */
function kept() {
  const told: (readonly ModelUse[])[] = [];
  return { told, hears: (used: readonly ModelUse[]) => told.push(used) };
}

const piReply = (more: object) => ({
  role: "assistant",
  model: "sample",
  usage: {
    input: 10,
    output: 20,
    cacheRead: 30,
    cacheWrite: 40,
    reasoning: 5,
    cost: { total: 0.1 },
  },
  ...more,
});

void test("Pi counts every message on the person's own key, by the model that answered", () => {
  const { told, hears } = kept();
  const usage = piUsage(hears);
  usage(piReply({}));
  usage(piReply({}));
  usage(piReply({ responseModel: "sample-2027" }));
  usage({ role: "assistant" });
  const tokens = { input: 10, cacheRead: 30, cacheWrite: 40, output: 20, reasoning: 5 };
  const twice = { input: 20, cacheRead: 60, cacheWrite: 80, output: 40, reasoning: 10 };
  assert.deepEqual(told.at(-1), [
    { model: "sample", ownKey: true, tokens: twice, costUsd: 0.2 },
    { model: "sample-2027", ownKey: true, tokens, costUsd: 0.1 },
  ]);
});

void test("a message Pi has no price for leaves its model's cost unknown", () => {
  const { told, hears } = kept();
  const usage = piUsage(hears);
  usage(piReply({}));
  usage(
    piReply({ usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, cost: { total: 0 } } }),
  );
  assert.deepEqual(told.at(-1), [
    {
      model: "sample",
      ownKey: true,
      tokens: { input: 11, cacheRead: 30, cacheWrite: 40, output: 21, reasoning: 5 },
    },
  ]);
});
