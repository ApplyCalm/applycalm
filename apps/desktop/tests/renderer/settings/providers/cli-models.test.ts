// The tools the agent picker lists in its first frame after a restart.
import assert from "node:assert/strict";
import { test } from "node:test";
import { lastFound } from "../../../../src/renderer/settings/providers/cli-models.ts";

void test("a tool only the picker ever read is in the picker's first frame", () => {
  const models = [{ id: "one", name: "One" }];
  assert.deepEqual(
    lastFound([
      { kind: "cli", provider: "antigravity", catalog: { state: "models", models } },
      { kind: "cli", provider: "grok", catalog: { state: "missing", models: [] } },
    ]),
    ["antigravity"],
  );
});
