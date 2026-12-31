// What the last lines of Claude Code and Grok Build say a turn used, in the shapes they print.
import assert from "node:assert/strict";
import { test } from "node:test";
import { claudeReader } from "../../src/cli/claude.ts";
import { grokReader } from "../../src/cli/grok.ts";
import { grokAnswered } from "../../src/cli/usage.ts";
import { withTool } from "./tool.ts";

const claudeEnd = {
  type: "result",
  subtype: "success",
  is_error: false,
  total_cost_usd: 0.5,
  modelUsage: {
    "claude-sample[1m]": {
      inputTokens: 5,
      outputTokens: 70,
      cacheReadInputTokens: 900,
      cacheCreationInputTokens: 60,
      costUSD: 0.4,
    },
    "claude-small": {
      inputTokens: 9,
      outputTokens: 1,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
      costUSD: 0.1,
    },
  },
};
const heard = (read: ReturnType<typeof claudeReader>, line: object) =>
  read(JSON.stringify(line)).filter(({ kind }) => kind === "usage" || kind === "ended");

void test("Claude Code's last line counts each model, with the cost it reckons", () => {
  const used = [
    {
      model: "claude-sample",
      tokens: { input: 5, cacheRead: 900, cacheWrite: 60, output: 70 },
      costUsd: 0.4,
    },
    {
      model: "claude-small",
      tokens: { input: 9, cacheRead: 0, cacheWrite: 0, output: 1 },
      costUsd: 0.1,
    },
  ];
  assert.deepEqual(heard(claudeReader(false), claudeEnd), [
    { kind: "usage", used },
    { kind: "ended" },
  ]);
  // A key pays by the token, where a subscription does not.
  const keyed = claudeReader(false);
  keyed(JSON.stringify({ type: "system", subtype: "init", apiKeySource: "ANTHROPIC_API_KEY" }));
  const own = used.map((one) => ({ ...one, ownKey: true }));
  assert.deepEqual(heard(keyed, claudeEnd)[0], { kind: "usage", used: own });
  const subscribed = claudeReader(false);
  subscribed(JSON.stringify({ type: "system", subtype: "init", apiKeySource: "none" }));
  assert.deepEqual(heard(subscribed, claudeEnd)[0], { kind: "usage", used });
  assert.deepEqual(heard(claudeReader(false), { ...claudeEnd, modelUsage: "none" }), [
    { kind: "ended" },
  ]);
});

const grokEnd = {
  type: "result",
  subtype: "success",
  is_error: false,
  usage: {
    input_tokens: 40,
    cache_read_input_tokens: 500,
    cache_creation_input_tokens: 0,
    output_tokens: 30,
    reasoning_tokens: 12,
  },
};
const grokHeard = (line: object) => grokReader(JSON.stringify(line))[0];

void test("Grok Build's last line counts by model, or the turn as a whole", () => {
  const tokens = { input: 40, cacheRead: 500, cacheWrite: 0, output: 30, reasoning: 12 };
  assert.deepEqual(grokHeard({ ...grokEnd, modelUsage: {} }), {
    kind: "usage",
    used: [{ tokens }],
  });
  const one = { inputTokens: 40, outputTokens: 30, cacheReadInputTokens: 500, modelCalls: 2 };
  const modelUsage = { "grok-sample": { ...one, costUSD: 0.02 } };
  const priced = { ...grokEnd, modelUsage, total_cost_usd: 0.02 };
  // One model did the whole turn, so the turn's reasoning is that model's.
  assert.deepEqual(grokHeard(priced), {
    kind: "usage",
    used: [{ model: "grok-sample", tokens, costUsd: 0.02 }],
  });
  // Grok says that a missing total means unknown, never free, and marks one that is not whole.
  const { total_cost_usd: _, ...unpriced } = priced;
  for (const unknown of [unpriced, { ...priced, cost_is_partial: true }])
    assert.deepEqual(grokHeard(unknown), {
      kind: "usage",
      used: [{ model: "grok-sample", tokens }],
    });
  assert.deepEqual(grokHeard({ ...grokEnd, usage: null }), { kind: "ended" });
});

void test("Grok Build's cost counts where only the turn as a whole has one", () => {
  const tokens = { input: 40, cacheRead: 500, cacheWrite: 0, output: 30, reasoning: 12 };
  const total = { ...grokEnd, total_cost_usd: 0.02 };
  assert.deepEqual(grokHeard(total), { kind: "usage", used: [{ tokens, costUsd: 0.02 }] });
  const one = { inputTokens: 20, outputTokens: 15, cacheReadInputTokens: 250 };
  const own = { input: 20, cacheRead: 250, output: 15 };
  assert.deepEqual(grokHeard({ ...total, modelUsage: { "grok-sample": one } }), {
    kind: "usage",
    used: [{ model: "grok-sample", tokens, costUsd: 0.02 }],
  });
  // No one says which of two models cost how much, so the cost names neither.
  const modelUsage = { "grok-sample": one, "grok-small": one };
  assert.deepEqual(grokHeard({ ...total, modelUsage }), {
    kind: "usage",
    used: [
      { model: "grok-sample", tokens: own },
      { model: "grok-small", tokens: own },
      { model: "", costUsd: 0.02 },
    ],
  });
});

void test("Grok Build's agent counts by model as it answers a prompt, in tokens and ticks", () => {
  const one = {
    inputTokens: 200,
    outputTokens: 20,
    totalTokens: 220,
    cachedReadTokens: 120,
    cacheCreationTokens: 0,
    reasoningTokens: 8,
    modelCalls: 2,
    costUsdTicks: 50_000_000,
  };
  const { costUsdTicks: _, ...unpriced } = one;
  const small = { ...unpriced, inputTokens: 5, cachedReadTokens: 0 };
  const modelUsage = { "grok-sample": one, "grok-small": small };
  const answer = (more: object = {}) => ({
    stopReason: "end_turn",
    _meta: { totalTokens: 110, usage: { ...one, modelUsage, ...more } },
  });
  // Its input holds what came from the cache.
  const tokens = { input: 80, cacheRead: 120, cacheWrite: 0, output: 20, reasoning: 8 };
  const other = { model: "grok-small", tokens: { ...tokens, input: 5, cacheRead: 0 } };
  assert.deepEqual(grokAnswered(answer()), [
    { model: "grok-sample", tokens, costUsd: 0.005 },
    other,
  ]);
  // Grok marks a cost that is not whole.
  assert.deepEqual(grokAnswered(answer({ costIsPartial: true })), [
    { model: "grok-sample", tokens },
    other,
  ]);
  assert.deepEqual(grokAnswered({ stopReason: "cancelled" }), []);
});

void test("each tool's counts reach the turn", async () => {
  const tokens = { input: 10, cacheRead: 30, output: 20 };
  for (const provider of ["claude", "grok"] as const)
    await withTool(provider, async (tool) => {
      assert.equal(await tool.run("counted"), "completed");
      assert.deepEqual(tool.used, [[{ model: "counted", tokens }]]);
    });
  for (const provider of ["antigravity", "kiro"] as const)
    await withTool(provider, async (tool) => {
      tool.plant("counted");
      assert.equal(await tool.run("two"), "completed");
      assert.deepEqual(tool.used, [[{ model: "two", tokens }]]);
    });
});
