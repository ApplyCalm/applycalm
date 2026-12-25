// What Codex says of the tokens a turn used, in the shape its app server sends.
import assert from "node:assert/strict";
import { test } from "node:test";
import { codexUsage } from "../../src/codex/usage.ts";
import type { ModelUse } from "../../src/token-usage.ts";

/** Keeps each account of a turn's use, the last of which stands. */
function kept() {
  const told: (readonly ModelUse[])[] = [];
  return { told, hears: (used: readonly ModelUse[]) => told.push(used) };
}

const total = (inputTokens: number, outputTokens: number) => ({
  totalTokens: inputTokens + outputTokens,
  inputTokens,
  cachedInputTokens: 30,
  cacheWriteInputTokens: 10,
  outputTokens,
  reasoningOutputTokens: 5,
});
const codexTold = (threadId: string, tokens: object) => ({
  method: "thread/tokenUsage/updated",
  params: { threadId, tokenUsage: { total: tokens } },
});

const counted = (input: number, cacheRead: number, cacheWrite: number, output: number) => ({
  model: "sample-model",
  ownKey: true,
  tokens: { input, cacheRead, cacheWrite, output, reasoning: cacheRead / 6 },
});

void test("Codex counts cached tokens inside its input, and each thread's last total stands", () => {
  const { told, hears } = kept();
  const usage = codexUsage(hears, { model: "sample-model", ownKey: true });
  usage(codexTold("one", total(100, 20)));
  usage(codexTold("one", total(200, 40)));
  usage(codexTold("two", total(100, 10)));
  usage(codexTold("one", { totalTokens: -1 }));
  usage({ method: "turn/started", params: {} });
  assert.deepEqual(told, [
    [counted(60, 30, 10, 20)],
    [counted(160, 30, 10, 40)],
    [counted(220, 60, 20, 50)],
  ]);
});

void test("a count Codex leaves out is left out, and never told as none", () => {
  const { told, hears } = kept();
  const usage = codexUsage(hears, { model: "sample-model" });
  usage(codexTold("one", { totalTokens: 120, inputTokens: 100, outputTokens: 20 }));
  assert.deepEqual(told, [[{ model: "sample-model", tokens: { input: 100, output: 20 } }]]);
});
