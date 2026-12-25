// The two agents of "Tailor with two models", as the dialog's pickers change them.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Agent } from "../../../src/shared/job.ts";
import { alike, withPick } from "../../../src/renderer/workspace/two-agents.ts";

const CODEX: Agent = { account: null, model: "gpt-made-up", effort: "high", serviceTier: null };
const NONE = { account: null, model: null, effort: null, serviceTier: null };

void test("a pick of Codex's keeps the parts it leaves out", () => {
  assert.deepEqual(withPick(CODEX, { effort: "low" }), { ...CODEX, effort: "low" });
  assert.deepEqual(withPick(CODEX, { account: "codex-1", model: null }), {
    ...CODEX,
    account: "codex-1",
    model: null,
  });
});

void test("a pick of another provider takes nothing along, to it or back", () => {
  const claude = withPick(CODEX, { cli: "claude", model: "claude/sample" });
  assert.deepEqual(claude, { ...NONE, cli: "claude", model: "claude/sample" });
  const level = withPick(claude, { cli: "claude", model: "claude/sample", effort: "low" });
  assert.deepEqual(level, { ...claude, effort: "low" });
  assert.deepEqual(withPick(level, { account: null, model: "gpt-made-up" }), {
    ...NONE,
    model: "gpt-made-up",
  });
});

void test("two agents are alike only when nothing about them differs", () => {
  assert.equal(alike(CODEX, { ...CODEX }), true);
  for (const change of [
    { account: "codex-1" },
    { model: "gpt-other" },
    { effort: "low" },
    { serviceTier: "priority" },
    { cli: "claude", model: "gpt-made-up" },
  ] as const)
    assert.equal(alike(CODEX, { ...CODEX, ...change }), false);
});
