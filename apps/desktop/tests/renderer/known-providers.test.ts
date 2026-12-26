import assert from "node:assert/strict";
import { test } from "node:test";
import { knownModels } from "../../src/renderer/known-providers.ts";
import { parseKnownProviders } from "../../src/shared/known-providers.ts";

const PI = "pi-00000000-0000-4000-8000-000000000001";
const CODEX = "codex-00000000-0000-4000-8000-000000000001";
const option = (id: string) => ({
  id,
  displayName: id,
  isDefault: false,
  efforts: [],
  defaultEffort: null,
  speeds: [],
  defaultSpeed: "default",
});
const overview = {
  state: "ready",
  binaryPath: null,
  configuredPath: null,
  version: "1.0.0",
  signedIn: true,
  accountKind: null,
  selectedModel: null,
  activeModel: null,
  ownModel: null,
  configuredEffort: null,
  configuredServiceTier: null,
  checkedAt: "2026-12-26T10:00:00.000Z",
  missingFiles: false,
};

void test("each setup is known by the models it listed itself", () => {
  const known = parseKnownProviders([
    { kind: "codex", account: null, overview: { ...overview, models: [option("sol")] } },
    { kind: "codex", account: CODEX, overview: { ...overview, models: [option("luna")] } },
    { kind: "pi", models: [{ id: "openai/one", name: "One", reasoningEfforts: [] }] },
    { kind: "pi", account: PI, models: [{ id: "openai/two", name: "Two", reasoningEfforts: [] }] },
    { kind: "openCode", models: [{ id: "mistral/one", name: "One" }] },
    {
      kind: "cli",
      provider: "claude",
      catalog: { state: "models", models: [{ id: "claude/opus", name: "Opus" }] },
    },
  ]);
  assert.deepEqual(knownModels(known, "codex"), ["sol"]);
  assert.deepEqual(knownModels(known, CODEX), ["luna"]);
  assert.deepEqual(knownModels(known, "pi"), ["openai/one"]);
  assert.deepEqual(knownModels(known, PI), ["openai/two"]);
  assert.deepEqual(knownModels(known, "opencode"), ["mistral/one"]);
  assert.deepEqual(knownModels(known, "claude"), ["claude/opus"]);
  assert.deepEqual(knownModels(known, "grok"), []);
});
