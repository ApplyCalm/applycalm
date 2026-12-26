import assert from "node:assert/strict";
import { test } from "node:test";
import {
  andCustom,
  andCustomCodex,
  calledIn,
  withoutModel,
} from "../../src/renderer/custom-models.ts";
import type { CodexOverview } from "../../src/shared/settings-info.ts";

const WORK = "claude-00000000-0000-4000-8000-000000000001";
const LISTED = [{ id: "claude/opus", name: "Opus", reasoningEfforts: ["low", "high"] }];

void test("the person's models come after the listed ones, with no reasoning level to pick", () => {
  const custom = [{ id: "claude/one" }, { id: "claude/two", name: "Mine" }, { id: "claude/opus" }];
  for (const key of ["claude", WORK])
    assert.deepEqual(andCustom(key, LISTED, custom), [
      ...LISTED,
      { id: "claude/one", name: "one", reasoningEfforts: [] },
      { id: "claude/two", name: "Mine", reasoningEfforts: [] },
    ]);
});

void test("a list stays the very same with nothing typed, and an empty one stays empty", () => {
  const none: typeof LISTED = [];
  assert.equal(andCustom("claude", LISTED, []), LISTED);
  assert.equal(andCustom("claude", none, [{ id: "claude/one" }]), none);
});

const READY: CodexOverview = {
  state: "ready",
  binaryPath: "/made-up/codex",
  configuredPath: null,
  version: "1.0.0",
  signedIn: true,
  accountKind: "chatgpt",
  selectedModel: null,
  activeModel: "sol",
  ownModel: "sol",
  configuredEffort: null,
  configuredServiceTier: null,
  models: [
    {
      id: "sol",
      displayName: "Sol",
      isDefault: true,
      efforts: ["low"],
      defaultEffort: "low",
      speeds: [{ id: "fast", name: "Fast" }],
      defaultSpeed: "default",
    },
  ],
  checkedAt: "2026-12-26T10:00:00.000Z",
  missingFiles: false,
};

void test("Codex's list gets the person's models with no effort and no speed of their own", () => {
  const { models, ...rest } = andCustomCodex(READY, [{ id: "sol" }, { id: "mine", name: "Mine" }]);
  const { models: listed, ...before } = READY;
  assert.deepEqual(rest, before);
  assert.deepEqual(models, [
    ...listed,
    {
      id: "mine",
      displayName: "Mine",
      isDefault: false,
      efforts: [],
      defaultEffort: null,
      speeds: [],
      defaultSpeed: "default",
    },
  ]);
  assert.equal(andCustomCodex(READY, []), READY);
  const signedOut: CodexOverview = { ...READY, state: "signedOut", models: [] };
  assert.equal(andCustomCodex(signedOut, [{ id: "mine" }]), signedOut);
});

void test("a removed model leaves the menu's list, and the others keep their places", () => {
  assert.deepEqual(
    withoutModel({ source: "claude", hidden: ["a", "b"], order: ["b", "a", "c"] }, "a"),
    { source: "claude", hidden: ["b"], order: ["b", "c"] },
  );
});

void test("a model is called by its name, or as the person typed it", () => {
  assert.equal(calledIn(WORK, { id: "claude/one" }), "one");
  assert.equal(calledIn("claude", { id: "claude/one", name: "Mine" }), "Mine");
  assert.equal(calledIn("opencode", { id: "openai/one" }), "openai/one");
});
