// What an agent says a turn used, in the shapes OpenCode, Antigravity and Kiro send.
import assert from "node:assert/strict";
import { test } from "node:test";
import { acpUsage } from "../../src/acp/usage.ts";
import type { ModelUse } from "../../src/token-usage.ts";

/** Keeps each account of a turn's use, the last of which stands. */
function kept() {
  const told: (readonly ModelUse[])[] = [];
  return { told, hears: (used: readonly ModelUse[]) => told.push(used) };
}

const answer = (usage?: object) => ({ stopReason: "end_turn", ...(usage ? { usage } : {}) });
const spent = { inputTokens: 10, outputTokens: 20, thoughtTokens: 5, cachedReadTokens: 100 };

void test("an agent of the Agent Client Protocol counts each prompt, which add up", () => {
  const { told, hears } = kept();
  const usage = acpUsage(hears, "sample", {});
  usage.answered(answer({ ...spent, totalTokens: 130 }));
  usage.answered(answer({ ...spent, totalTokens: 130, thoughtTokens: null }));
  usage.answered(answer());
  // Neither prompt told of a write to the cache, which is not the same as none.
  const tokens = { input: 10, cacheRead: 100, output: 20, reasoning: 5 };
  assert.deepEqual(told, [
    [{ model: "sample", tokens }],
    [
      {
        model: "sample",
        tokens: { input: 20, cacheRead: 200, output: 40, reasoning: 5 },
      },
    ],
  ]);
});

void test("OpenCode counts reasoning apart from output, and tells the session's cost in dollars", () => {
  const { told, hears } = kept();
  const usage = acpUsage(hears, "openai/sample", { ownKey: true, thoughtsApart: true });
  const cost = (amount: number, currency = "USD") =>
    usage.hear({ sessionUpdate: "usage_update", used: 1, size: 2, cost: { amount, currency } });
  cost(0.01);
  cost(0.03);
  cost(9, "EUR");
  usage.answered(answer({ ...spent, totalTokens: 135 }));
  assert.deepEqual(told.at(-1), [
    {
      model: "openai/sample",
      ownKey: true,
      costUsd: 0.03,
      tokens: { input: 10, cacheRead: 100, output: 25, reasoning: 5 },
    },
  ]);
  // OpenCode says 0 for a model it has no price of.
  const free = kept();
  const unpriced = acpUsage(free.hears, "openai/sample", { ownKey: true });
  const none = { amount: 0, currency: "USD" };
  unpriced.hear({ sessionUpdate: "usage_update", used: 1, size: 2, cost: none });
  assert.equal(free.told.length, 0);
  unpriced.answered(answer({ ...spent, totalTokens: 130 }));
  const [report] = free.told[0] ?? [];
  assert.ok(report?.tokens);
  assert.ok(!("costUsd" in report));
});

void test("Kiro tells credits as each reply ends, and no tokens", () => {
  const { told, hears } = kept();
  const usage = acpUsage(hears, "sample", {});
  const ends = (summary: object) =>
    usage.hear({
      sessionUpdate: "session_info_update",
      _meta: { kiro: { kind: "turn_completion", promptTurnSummaries: [summary] } },
    });
  ends({ unit: "credit", unitPlural: "credits", usage: 0.25 });
  ends({ unit: "credit", unitPlural: "credits", usage: 0.5 });
  ends({ unit: "second", unitPlural: "seconds", usage: 90 });
  assert.deepEqual(told, [
    [{ model: "sample", credits: 0.25 }],
    [{ model: "sample", credits: 0.75 }],
  ]);
});

void test("an agent that counts by model adds up each model's prompts", () => {
  const { told, hears } = kept();
  const used = [
    { model: "large", tokens: { input: 1, output: 2, cacheRead: 3 }, costUsd: 0.5 },
    { model: "small", tokens: { input: 4, output: 5 } },
  ];
  const usage = acpUsage(hears, "sample", { byModel: () => used });
  usage.answered(answer());
  usage.answered(answer());
  assert.deepEqual(told, [
    used,
    [
      { model: "large", tokens: { input: 2, output: 4, cacheRead: 6 }, costUsd: 1 },
      { model: "small", tokens: { input: 8, output: 10 } },
    ],
  ]);
  // One that told of nothing yet has no account of the turn.
  const none = kept();
  acpUsage(none.hears, "sample", { byModel: () => [] }).answered(answer());
  assert.deepEqual(none.told, []);
});
