// The Workspace's picker of the agent that runs an application's next turn (T3_FEATURES row 68):
// what it offers for the account's catalog, and what a pick keeps.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Agent } from "../../../src/shared/job.ts";
import type { CodexOverview } from "../../../src/shared/settings-info.ts";
import { agentTraits, agentWords, onAccount } from "../../../src/renderer/workspace/agent-pick.ts";

// Made-up data only (AGENTS.md, rule 8).
const WORK = { id: "codex-11111111-1111-4111-8111-111111111111", name: "Work" };
const OWN: Agent = { account: null, model: null, effort: null, serviceTier: null };

const model = (id: string, efforts: readonly string[], fast: boolean) => ({
  id,
  displayName: id.toUpperCase(),
  isDefault: false,
  efforts,
  defaultEffort: efforts[0] ?? null,
  speeds: fast ? [{ id: "priority", name: "Fast" }] : [],
  defaultSpeed: "default",
});

/** An account whose config names Sol, while Settings names Astra for every run. */
const OVERVIEW: CodexOverview = {
  state: "ready",
  binaryPath: "/opt/codex",
  configuredPath: null,
  version: "0.174.0",
  signedIn: true,
  accountKind: "chatgpt",
  selectedModel: "gpt-astra",
  activeModel: "gpt-astra",
  ownModel: "gpt-sol",
  configuredEffort: null,
  configuredServiceTier: null,
  models: [model("gpt-sol", ["low", "high"], true), model("gpt-astra", ["medium"], false)],
  checkedAt: "2026-12-07T10:00:00.000Z",
};

void test("the rows offer the picked model's efforts and speeds, and Codex's own model's when none is picked", () => {
  const picked = agentTraits(OVERVIEW, { ...OWN, model: "gpt-astra", effort: "medium" });
  assert.deepEqual(picked.effort, {
    efforts: ["medium"],
    selected: "medium",
    modelDefault: "medium",
  });
  assert.equal(picked.speed, null);
  // No model picked runs Codex's own, though Settings names another for runs with no pick.
  const own = agentTraits(OVERVIEW, { ...OWN, effort: "high", serviceTier: "priority" });
  assert.deepEqual(own.effort, { efforts: ["low", "high"], selected: "high", modelDefault: "low" });
  assert.equal(own.speed?.selected, "priority");
});

void test("another account takes Codex's own model there and keeps the effort and speed", () => {
  const work: Agent = {
    account: WORK.id,
    model: "gpt-astra",
    effort: "high",
    serviceTier: "priority",
  };
  assert.deepEqual(onAccount(work, null), { ...work, account: null, model: null });
  assert.deepEqual(onAccount(work, WORK.id), work);
});

void test("the words name the account from Settings, and the person's own Codex by no name", () => {
  const work: Agent = { account: WORK.id, model: "gpt-sol", effort: "low", serviceTier: null };
  assert.deepEqual(agentWords(work, [WORK]), {
    name: "Work",
    model: "gpt-sol",
    effort: "low",
    serviceTier: null,
  });
  assert.deepEqual(agentWords(OWN, [WORK]), {
    name: null,
    model: null,
    effort: null,
    serviceTier: null,
  });
});
