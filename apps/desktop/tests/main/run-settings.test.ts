// The models a person typed for Codex, from the saved settings to a turn of a stand-in Codex.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { importHarness, type PickedCodex } from "../../src/main/import-harness.ts";
import { ownTools } from "../../src/main/own-tools.ts";
import { codexChosen } from "../../src/main/run-settings.ts";
import { typedTurns } from "../../src/main/typed-turns.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { withTool } from "../../src/shared/tool-setup.ts";

const STAND_IN = "../../../../packages/harness-bridge/tests/fixtures/codex/mock-server.ts";
const ACCOUNT = "codex-00000000-0000-4000-8000-000000000001";
const TYPED = "gpt-6.2-sol-typed";
const NOT_LISTED = /ModelNotInCatalog/;

/** A computer whose Codex is the stand-in, and the turns its settings give. */
function computer() {
  const data = mkdtempSync(join(tmpdir(), "run-settings-"));
  const env = { PATH: process.env["PATH"] ?? "", HOME: data };
  let settings: Settings = {
    language: "en",
    appearance: "system",
    codexPath: fileURLToPath(new URL(STAND_IN, import.meta.url)),
    codexAccounts: [{ id: ACCOUNT, name: "Work" }],
  };
  const secrets = { of: () => null, open: () => "" };
  const tools = ownTools({
    env,
    settings: () => settings,
    secrets: { ...secrets, now: () => secrets },
  });
  const searchRoots = { pathDirs: [], home: data, appDirs: [], platform: process.platform };
  const harness = typedTurns().counting(
    importHarness(undefined, env, {
      codex: (now = tools.now()) => codexChosen(data, settings, { searchRoots, tools: now }),
    }),
    tools.now,
  );
  return {
    types: (models: readonly string[], setup?: string) => {
      const change = { provider: "codex", models: models.map((id) => ({ id })) } as const;
      settings = withTool(settings, setup === undefined ? change : { ...change, setup }, data);
    },
    runs: (picked: PickedCodex, reading = tools.now()) =>
      Effect.runPromise(
        harness(undefined, false, picked, { tools: reading }).runTurn({
          cwd: mkdtempSync(join(data, "turn-")),
          prompt: "",
          compactPrompt: "",
          task: "Read this job.",
          server: { url: "http://127.0.0.1:9/mcp", authorization: "made-up", toolTimeoutSec: 5 },
        }),
      ),
  };
}

void test("a model the person typed runs until they remove it", async () => {
  const { types, runs } = computer();
  await assert.rejects(runs({ model: TYPED }), NOT_LISTED);
  types([TYPED]);
  assert.equal(await runs({ model: TYPED }), "completed");
  types([]);
  await assert.rejects(runs({ model: TYPED }), NOT_LISTED);
});

void test("what a pick or a saved run says of typed models counts for nothing", async () => {
  const { types, runs } = computer();
  const picked = { model: TYPED, customModels: [TYPED] };
  await assert.rejects(runs(picked), NOT_LISTED);
  types(["gpt-6.2-sol-other"]);
  await assert.rejects(runs(picked), NOT_LISTED);
});

void test("a model typed for one account runs on that account alone", async () => {
  const { types, runs } = computer();
  types([TYPED], ACCOUNT);
  assert.equal(await runs({ model: TYPED, account: ACCOUNT }), "completed");
  await assert.rejects(runs({ model: TYPED }), NOT_LISTED);
});
