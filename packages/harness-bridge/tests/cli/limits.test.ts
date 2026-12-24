// A turn of each provider's own tool that ends at the person's usage limit, on stand-ins.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Result } from "effect";
import type { CliFailure } from "../../src/cli/provider.ts";
import { withTool } from "./tool.ts";

async function limitOf(turn: Effect.Effect<string, CliFailure>) {
  const result = await Effect.runPromise(Effect.result(turn));
  assert.ok(Result.isFailure(result));
  assert.equal(result.failure.step, "prompt");
  return result.failure.limit;
}
const RESETS = "2027-01-15T08:00:00.000Z";

void test("Claude Code's limit reaches the turn as it is told, and its note of it is no reply", () =>
  withTool("claude", async (tool) => {
    const said = "You've hit your session limit · resets 3pm";
    assert.deepEqual(await limitOf(tool.turn("limit")), { said, resetsAt: RESETS });
    assert.deepEqual(tool.limits, [[{ minutes: 300, usedPercent: 100, resetsAt: RESETS }]]);
    assert.ok(!tool.said.includes(said));
  }));

void test("Grok Build's error names the limit without a time", () =>
  withTool("grok", async (tool) => {
    assert.deepEqual(await limitOf(tool.turn("limit")), { said: "429 Too Many Requests" });
    assert.deepEqual(tool.limits, []);
  }));

void test("Antigravity's and Kiro's refusal of the task names the limit its details hold", async () => {
  for (const provider of ["antigravity", "kiro"] as const)
    await withTool(provider, async (tool) => {
      tool.plant("limited");
      const said = "Usage limit reached. Resets at 2027-01-15T10:00:00+02:00";
      assert.deepEqual(await limitOf(tool.turn("two")), { said, resetsAt: RESETS });
    });
});
