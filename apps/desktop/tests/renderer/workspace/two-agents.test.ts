// The two agents of "Tailor with two models", as the dialog's pickers change them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pickedOn } from "../../../src/shared/fallback.ts";
import type { Agent } from "../../../src/shared/job.ts";
import type { KnownProviders } from "../../../src/shared/known-providers.ts";
import { modelNamed, modelRan, sameModel } from "../../../src/renderer/workspace/two-agents.ts";

const CODEX: Agent = { account: null, model: "gpt-made-up", effort: "high", serviceTier: null };
const NONE = { account: null, model: null, effort: null, serviceTier: null };

void test("a pick of Codex's keeps the parts it leaves out", () => {
  assert.deepEqual(pickedOn(CODEX, { effort: "low" }), { ...CODEX, effort: "low" });
  assert.deepEqual(pickedOn(CODEX, { account: "codex-1", model: null }), {
    ...CODEX,
    account: "codex-1",
    model: null,
  });
});

void test("a pick of another provider takes nothing along, to it or back", () => {
  const claude = pickedOn(CODEX, { cli: "claude", model: "claude/sample" });
  assert.deepEqual(claude, { ...NONE, cli: "claude", model: "claude/sample" });
  const level = pickedOn(claude, { cli: "claude", model: "claude/sample", effort: "low" });
  assert.deepEqual(level, { ...claude, effort: "low" });
  assert.deepEqual(pickedOn(level, { account: null, model: "gpt-made-up" }), {
    ...NONE,
    model: "gpt-made-up",
  });
});

const model = (id: string, displayName: string) => ({
  id,
  displayName,
  isDefault: false,
  efforts: [],
  defaultEffort: null,
  speeds: [],
  defaultSpeed: "standard",
});
const OVERVIEW = {
  state: "ready" as const,
  binaryPath: "/usr/local/bin/codex",
  configuredPath: null,
  version: "1.0.0",
  signedIn: true,
  accountKind: "chatgpt",
  selectedModel: null,
  activeModel: null,
  ownModel: "gpt-made-up",
  configuredEffort: null,
  configuredServiceTier: null,
  models: [model("gpt-made-up", "GPT Made-up"), model("gpt-other", "GPT Other")],
  checkedAt: "2026-12-25T09:00:00.000Z",
  missingFiles: false,
};
const KNOWN: KnownProviders = [
  { kind: "codex", account: null, overview: OVERVIEW },
  { kind: "codex", account: "codex-1", overview: OVERVIEW },
  {
    kind: "cli",
    provider: "claude",
    catalog: { state: "models", models: [{ id: "claude/sample", name: "Sample 5" }] },
  },
];
const DEFAULT: Agent = { ...CODEX, model: null, effort: null };
const CLAUDE: Agent = { ...NONE, cli: "claude", model: "claude/sample" };

void test("a model goes by its provider's name for it, also the one an account picks itself", () => {
  assert.equal(modelNamed(KNOWN, CODEX).name, "GPT Made-up");
  assert.equal(modelNamed(KNOWN, DEFAULT).name, "GPT Made-up");
  assert.equal(modelNamed(KNOWN, CLAUDE).name, "Sample 5");
});

void test("a model no list holds goes by its id, and one nobody told of has no name", () => {
  assert.equal(modelNamed(KNOWN, { ...CODEX, model: "gpt-gone" }).name, "gpt-gone");
  assert.equal(modelNamed([], CLAUDE).name, "sample");
  assert.equal(modelNamed([], DEFAULT).name, null);
});

void test("a run that named no model is never named by what its account picks today", () => {
  assert.equal(modelRan(KNOWN, DEFAULT), null);
  assert.equal(modelRan(KNOWN, CODEX), "GPT Made-up");
  assert.equal(modelRan(KNOWN, CLAUDE), "Sample 5");
});

void test("two agents on one model are the same, whatever their account, effort or speed", () => {
  const others: readonly (readonly [KnownProviders, Agent])[] = [
    [KNOWN, { ...CODEX, account: "codex-1" }],
    [KNOWN, { ...DEFAULT, account: "codex-1" }],
    [KNOWN, { ...CODEX, effort: "low" }],
    [KNOWN, { ...CODEX, serviceTier: "priority" }],
    [KNOWN, { ...NONE, pi: true, model: "openai/gpt-made-up" }],
    [[], CODEX],
  ];
  for (const [known, other] of others) assert.equal(sameModel(known, CODEX, other), true);
  // Before either list is read, the default of two accounts is still one default.
  assert.equal(sameModel([], DEFAULT, { ...DEFAULT, account: "codex-1" }), true);
});

void test("two models are different, also when one of them is not known by name yet", () => {
  for (const [known, other] of [
    [KNOWN, { ...CODEX, model: "gpt-other" }],
    [KNOWN, CLAUDE],
    [[], DEFAULT],
  ] as const)
    assert.equal(sameModel(known, CODEX, other), false);
  assert.equal(sameModel([], DEFAULT, { ...NONE, pi: true }), false);
});

void test("a model of an added account goes by that account's list, or by the person's own name", () => {
  const account = "claude-00000000-0000-4000-8000-000000000001";
  const models = [{ id: "claude/sample", name: "Sample at work" }];
  const work = { state: "models" as const, models };
  const known: KnownProviders = [
    ...KNOWN,
    { kind: "cli", provider: "claude", account, catalog: work },
  ];
  assert.equal(modelNamed(known, { ...CLAUDE, account }).name, "Sample at work");
  assert.equal(modelNamed(known, CLAUDE).name, "Sample 5");
  const typed = { ...CLAUDE, model: "claude/mine" };
  assert.equal(modelNamed(known, typed, "My model").name, "My model");
  assert.equal(modelRan(known, { ...CODEX, model: "gpt-mine" }, "My model"), "My model");
  // A name the provider's list gives comes first.
  assert.equal(modelNamed(known, CLAUDE, "My model").name, "Sample 5");
});
