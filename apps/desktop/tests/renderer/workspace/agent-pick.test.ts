// The Workspace's picker of the agent that runs an application's next turn (T3_FEATURES row 68):
// what it offers for the account's catalog, and what a pick keeps.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Agent } from "../../../src/shared/job.ts";
import type { CodexOverview } from "../../../src/shared/settings-info.ts";
import {
  agentTraits,
  agentWords,
  isFast,
  listsModels,
  modelRows,
  modelsStatus,
  onAccount,
  pickedEffort,
} from "../../../src/renderer/workspace/agent-pick.ts";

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
  missingFiles: false,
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
  assert.deepEqual(onAccount(work, null), { account: null, model: null });
  assert.deepEqual(onAccount(work, WORK.id), {});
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

void test("the words leave out an effort or speed the model does not offer, as its run drops them", () => {
  const astra: Agent = {
    account: null,
    model: "gpt-astra",
    effort: "high",
    serviceTier: "priority",
  };
  assert.deepEqual(agentWords(astra, [WORK], OVERVIEW), {
    name: null,
    model: "gpt-astra",
    effort: null,
    serviceTier: null,
  });
  // No model picked runs Codex's own, Sol, which offers both.
  assert.deepEqual(agentWords({ ...astra, model: null }, [WORK], OVERVIEW), {
    name: null,
    model: null,
    effort: "high",
    serviceTier: "priority",
  });
  // A check that lists no models, as when Codex is signed out, tells nothing, so the pick shows.
  const signedOut: CodexOverview = { ...OVERVIEW, state: "signedOut", signedIn: false, models: [] };
  assert.deepEqual(agentWords(astra, [WORK], signedOut), {
    name: null,
    model: "gpt-astra",
    effort: "high",
    serviceTier: "priority",
  });
  // Before the menu has read the account's catalog, the words show the pick as it is.
  assert.deepEqual(agentWords(astra, [WORK]), {
    name: null,
    model: "gpt-astra",
    effort: "high",
    serviceTier: "priority",
  });
});

void test("the reasoning column is known only for a model the catalog lists", () => {
  // Astra is listed with one level, and a listed model with none is known to have none.
  assert.deepEqual(pickedEffort(OVERVIEW, { ...OWN, model: "gpt-astra" })?.efforts, ["medium"]);
  const bare: CodexOverview = { ...OVERVIEW, models: [model("gpt-sol", [], false)] };
  assert.equal(pickedEffort(bare, OWN), null);
  // Nothing was read of a picked model the list lacks, of Codex's own when the list lacks it, of
  // a catalog with no model, or before the catalog is read.
  assert.equal(pickedEffort(OVERVIEW, { ...OWN, model: "gpt-custom" }), undefined);
  assert.equal(pickedEffort({ ...OVERVIEW, ownModel: "gpt-custom" }, OWN), undefined);
  assert.equal(pickedEffort({ ...OVERVIEW, ownModel: null }, OWN), undefined);
  assert.equal(pickedEffort({ ...OVERVIEW, models: [] }, OWN), undefined);
  assert.equal(pickedEffort(undefined, OWN), undefined);
});

void test("Codex's own model is told by its row in the list, or by the first row when the list lacks it", () => {
  const listed = [
    { id: "gpt-sol", name: "GPT-SOL", own: true },
    { id: "gpt-astra", name: "GPT-ASTRA", own: false },
  ];
  assert.deepEqual(modelRows(OVERVIEW, null), { named: null, listed, missing: null });
  // The list lacks Codex's own model, so the first row names it.
  const plain = listed.map((row) => ({ ...row, own: false }));
  assert.deepEqual(modelRows({ ...OVERVIEW, ownModel: "gpt-custom" }, "gpt-astra"), {
    named: "gpt-custom",
    listed: plain,
    missing: null,
  });
  // Codex names no model of its own, so no row tells one.
  assert.deepEqual(modelRows({ ...OVERVIEW, ownModel: null }, null), {
    named: null,
    listed: plain,
    missing: null,
  });
  // A picked model the list lacks stands by its id, also before the catalog is read.
  assert.deepEqual(modelRows(OVERVIEW, "gpt-gone"), { named: null, listed, missing: "gpt-gone" });
  assert.deepEqual(modelRows(undefined, "gpt-gone"), {
    named: null,
    listed: [],
    missing: "gpt-gone",
  });
});

void test("Fast is Codex's Fast speed by either id, and no other speed", () => {
  assert.equal(isFast("priority"), true);
  assert.equal(isFast("fast"), true);
  assert.equal(isFast("default"), false);
  assert.equal(isFast("flex"), false);
  assert.equal(isFast(null), false);
});

void test("only a check that lists models is kept, so a signed-out one is read again", () => {
  assert.equal(listsModels(OVERVIEW), true);
  assert.equal(
    listsModels({ ...OVERVIEW, state: "signedOut", signedIn: false, models: [] }),
    false,
  );
  assert.equal(listsModels({ ...OVERVIEW, models: [] }), false);
  assert.equal(listsModels("failed"), false);
  assert.equal(listsModels("loading"), false);
});

void test("the models column says why it lists none: checking, a failed check, or a folder that changed", () => {
  const changed = { ...OVERVIEW, state: "homeChanged" as const, signedIn: false, models: [] };
  assert.equal(modelsStatus("loading"), "checking");
  assert.equal(modelsStatus("failed"), "failed");
  assert.equal(modelsStatus({ ...OVERVIEW, state: "error", models: [] }), "failed");
  assert.equal(modelsStatus({ ...OVERVIEW, state: "missing", models: [] }), "missing");
  assert.equal(modelsStatus(changed), "homeChanged");
  const own = { ...changed, accountFolderChanged: true as const };
  assert.equal(modelsStatus(own), "accountFolderChanged");
  assert.equal(modelsStatus(OVERVIEW), undefined);
  assert.equal(listsModels(changed), false);
});

void test("the models column names a default Codex folder ApplyCalm can't use", () => {
  const error = { ...OVERVIEW, state: "error" as const, signedIn: false, models: [] };
  assert.equal(modelsStatus({ ...error, folderUnusable: true }), "folderUnusable");
  assert.equal(modelsStatus(error), "failed");
});
