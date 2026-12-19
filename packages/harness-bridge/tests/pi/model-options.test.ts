import assert from "node:assert/strict";
import { test } from "node:test";
import { piThinkingLevels } from "../../src/pi/model-options.ts";

await test("Pi lists thinking levels only for reasoning models", () => {
  assert.deepEqual(piThinkingLevels({ reasoning: false }), []);
  assert.deepEqual(piThinkingLevels({ reasoning: true }), [
    "off",
    "minimal",
    "low",
    "medium",
    "high",
  ]);
});

await test("Pi needs a named mapping to enable its highest levels", () => {
  assert.deepEqual(
    piThinkingLevels({ reasoning: true, thinkingLevelMap: { xhigh: false, max: " " } }),
    ["off", "minimal", "low", "medium", "high"],
  );
});

await test("Pi follows each model's thinking level map", () => {
  assert.deepEqual(
    piThinkingLevels({
      reasoning: true,
      thinkingLevelMap: { minimal: null, high: "high", xhigh: "xhigh", max: null },
    }),
    ["off", "low", "medium", "high", "xhigh"],
  );
  assert.deepEqual(piThinkingLevels({ reasoning: true, thinkingLevelMap: [] }), [
    "off",
    "minimal",
    "low",
    "medium",
    "high",
  ]);
});
