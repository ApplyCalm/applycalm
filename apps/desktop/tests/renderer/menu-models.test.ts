import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultModels } from "../../src/renderer/menu-models.ts";
import { parseSettings } from "../../src/shared/settings.ts";

const named = (chosen: object) => [
  ...defaultModels(parseSettings({ language: "en", appearance: "system", ...chosen })),
];

void test("new applications have one default model, that of the agent Settings starts them with", () => {
  assert.deepEqual(named({}), []);
  assert.deepEqual(named({ codexModel: "sol" }), [["codex", "sol"]]);
  assert.deepEqual(named({ codexModel: "sol", cliModel: "claude/opus" }), [
    ["claude", "claude/opus"],
  ]);
  assert.deepEqual(named({ codexModel: "sol", piModel: "openai/gpt" }), [["pi", "openai/gpt"]]);
});
