// Which list says whether a picked model is still on offer (docs/T3_FEATURES.md, row 36).
import assert from "node:assert/strict";
import { test } from "node:test";
import { offeredModels } from "../../src/main/offered-models.ts";
import type { KnownProviders } from "../../src/shared/known-providers.ts";

const KNOWN: KnownProviders = [
  {
    kind: "cli",
    provider: "claude",
    catalog: {
      state: "models",
      models: [{ id: "claude/opus", name: "Opus", reasoningEfforts: ["high"] }],
    },
  },
  { kind: "pi", models: [{ id: "openai/gpt-made-up", name: "Sample", reasoningEfforts: ["low"] }] },
  {
    kind: "openCode",
    models: [{ id: "openai/gpt-made-up", name: "Sample", reasoningEfforts: ["high"] }],
  },
];

void test("the picker's own list answers for a model it holds, and asks no tool", async () => {
  const offered = offeredModels(
    () => KNOWN,
    () => assert.fail("asked"),
  );
  assert.deepEqual(await offered("claude", null, "claude/opus"), [
    { id: "claude/opus", efforts: ["high"] },
  ]);
  const model = "openai/gpt-made-up";
  assert.deepEqual(await offered("pi", null, model), [{ id: model, efforts: ["low"] }]);
  assert.deepEqual(await offered("opencode", null, model), [{ id: model, efforts: ["high"] }]);
});

void test("a model the list lacks, or a list nobody read, is asked for anew", async () => {
  const asked: unknown[] = [];
  const now = [{ id: "claude/new", efforts: [] }];
  const offered = offeredModels(
    () => KNOWN,
    async (...from) => {
      asked.push(from);
      return now;
    },
  );
  assert.equal(await offered("claude", null, "claude/new"), now);
  // The list of one account says nothing of another's.
  assert.equal(await offered("codex", "work", "gpt-made-up"), now);
  assert.deepEqual(asked, [
    ["claude", null],
    ["codex", "work"],
  ]);
  const failing = offeredModels(
    () => [],
    () => Promise.reject(new Error("signed out")),
  );
  await assert.rejects(failing("pi", null, "openai/gpt-made-up"), /signed out/);
});

void test("the list of one account answers for that account alone, for every provider", async () => {
  const account = "claude-00000000-0000-4000-8000-000000000001";
  const model = { id: "claude/opus", name: "Opus", reasoningEfforts: ["low"] };
  const work = { state: "models" as const, models: [model] };
  const offered = offeredModels(
    () => [...KNOWN, { kind: "cli", provider: "claude", account, catalog: work }],
    async () => [],
  );
  assert.deepEqual(await offered("claude", account, model.id), [
    { id: model.id, efforts: ["low"] },
  ]);
  assert.deepEqual(await offered("claude", null, model.id), [{ id: model.id, efforts: ["high"] }]);
  // The provider's own list says nothing of an account nobody read.
  assert.deepEqual(await offered("pi", "pi-1", "openai/gpt-made-up"), []);
  assert.deepEqual(await offered("opencode", "opencode-1", "openai/gpt-made-up"), []);
});
