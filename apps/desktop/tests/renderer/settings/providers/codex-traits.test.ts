import assert from "node:assert/strict";
import { test } from "node:test";
import type { CodexOverview } from "../../../../src/shared/settings-info.ts";
import { traitRows } from "../../../../src/renderer/settings/providers/codex-traits.ts";

const SOL = {
  id: "gpt-6.2-sol",
  displayName: "GPT-6.2-Sol",
  isDefault: true,
  efforts: ["low", "medium", "high", "xhigh", "max"],
  defaultEffort: "low",
  speeds: [{ id: "priority", name: "Fast" }],
  defaultSpeed: "default",
};
const PLAIN = {
  id: "gpt-5",
  displayName: "GPT-5",
  isDefault: false,
  efforts: [],
  defaultEffort: null,
  speeds: [],
  defaultSpeed: "default",
};
const OVERVIEW: CodexOverview = {
  state: "ready",
  binaryPath: "/opt/codex",
  configuredPath: null,
  version: "0.174.0",
  signedIn: true,
  accountKind: "chatgpt",
  selectedModel: null,
  activeModel: "gpt-6.2-sol",
  ownModel: "gpt-6.2-sol",
  configuredEffort: null,
  configuredServiceTier: null,
  models: [SOL, PLAIN],
  checkedAt: "2026-12-06T10:00:00.000Z",
  missingFiles: false,
};

void test("the rows offer the active model's efforts and speeds, Standard first", () => {
  assert.deepEqual(traitRows(OVERVIEW, {}), {
    effort: { efforts: SOL.efforts, selected: "low", modelDefault: "low" },
    speed: {
      speeds: [
        { id: "default", name: "default" },
        { id: "priority", name: "Fast" },
      ],
      selected: "default",
    },
  });
});

void test("the rows show the saved choice, then the Codex config's, as a run would use them", () => {
  const saved = traitRows(OVERVIEW, { effort: "max", serviceTier: "priority" });
  assert.equal(saved.effort?.selected, "max");
  assert.equal(saved.speed?.selected, "priority");
  const configured = { ...OVERVIEW, configuredEffort: "high", configuredServiceTier: "fast" };
  const fromConfig = traitRows(configured, { effort: "ultra" });
  assert.equal(fromConfig.effort?.selected, "high");
  assert.equal(fromConfig.speed?.selected, "priority");
});

void test("a model that offers neither, or a model Codex runs that the list lacks, has no rows", () => {
  assert.deepEqual(traitRows({ ...OVERVIEW, activeModel: "gpt-5" }, {}), {
    effort: null,
    speed: null,
  });
  assert.deepEqual(traitRows({ ...OVERVIEW, activeModel: "gpt-9" }, {}), {
    effort: null,
    speed: null,
  });
  assert.deepEqual(traitRows({ ...OVERVIEW, activeModel: null }, {}), {
    effort: null,
    speed: null,
  });
});

void test("a model whose catalog names no default effort still offers its efforts, none of them picked", () => {
  const noDefault = { ...SOL, defaultEffort: null };
  const rows = traitRows({ ...OVERVIEW, models: [noDefault] }, {});
  assert.deepEqual(rows.effort, { efforts: SOL.efforts, selected: null, modelDefault: null });
});
