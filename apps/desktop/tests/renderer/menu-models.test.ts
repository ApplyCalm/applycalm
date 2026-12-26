import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultModels, typedModels } from "../../src/renderer/menu-models.ts";
import { parseSettings } from "../../src/shared/settings.ts";

const named = (chosen: object) => [
  ...defaultModels(parseSettings({ language: "en", appearance: "system", ...chosen })),
];

void test("each setup has the models typed for it, and the menu keeps those of every setup", () => {
  const id = "opencode-00000000-0000-4000-8000-000000000001";
  const typed = typedModels(
    parseSettings({
      language: "en",
      appearance: "system",
      tools: { opencode: { models: [{ id: "openai/one" }] } },
      setups: [{ id, name: "Work", tool: { models: [{ id: "openai/two", name: "Two" }] } }],
    }),
  );
  assert.deepEqual(typed.customOf("opencode"), [{ id: "openai/one" }]);
  assert.deepEqual(typed.customOf(id), [{ id: "openai/two", name: "Two" }]);
  assert.deepEqual(typed.customOf("pi"), []);
  assert.equal(typed.isCustom("openCode", "openai/one"), true);
  assert.equal(typed.isCustom("openCode", "openai/two"), true);
  assert.equal(typed.isCustom("openCode", "openai/three"), false);
  assert.equal(typed.isCustom("pi", "openai/one"), false);
});

void test("new applications have one default model, that of the agent Settings starts them with", () => {
  assert.deepEqual(named({}), []);
  assert.deepEqual(named({ codexModel: "sol" }), [["codex", "sol"]]);
  assert.deepEqual(named({ codexModel: "sol", cliModel: "claude/opus" }), [
    ["claude", "claude/opus"],
  ]);
  assert.deepEqual(named({ codexModel: "sol", piModel: "openai/gpt" }), [["pi", "openai/gpt"]]);
});
