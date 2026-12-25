// The fallback agent of Settings, as its picker makes it. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultAgent, pickedOn, sameFallback } from "../../src/shared/fallback.ts";
import type { Agent } from "../../src/shared/job.ts";
import type { Settings } from "../../src/shared/settings.ts";

const BASE: Settings = { language: "en", appearance: "light" };
const OWN: Agent = { account: null, model: null, effort: null, serviceTier: null };
const CLAUDE: Agent = { ...OWN, cli: "claude", model: "claude/opus", effort: "high" };

void test("a pick of another provider leaves nothing of the agent before it", () => {
  const work: Agent = { ...OWN, account: "codex-1", model: "gpt-made-up", serviceTier: "fast" };
  assert.deepEqual(pickedOn(work, { cli: "claude", model: "claude/opus" }), {
    ...CLAUDE,
    effort: null,
  });
  assert.deepEqual(pickedOn(CLAUDE, { account: null, model: null }), OWN);
  assert.deepEqual(pickedOn(CLAUDE, { cli: "claude", model: "claude/sonnet" }), {
    ...CLAUDE,
    model: "claude/sonnet",
    effort: null,
  });
});

void test("a pick of a part of Codex keeps the rest", () => {
  const work: Agent = { ...OWN, model: "gpt-made-up", effort: "low" };
  assert.deepEqual(pickedOn(work, { effort: "high" }), { ...work, effort: "high" });
});

void test("the agent of Settings is read with the level saved for it", () => {
  assert.deepEqual(defaultAgent(BASE), OWN);
  assert.deepEqual(
    defaultAgent({ ...BASE, cliModel: "claude/opus", cliEffort: "high", codexModel: "gpt" }),
    CLAUDE,
  );
  assert.deepEqual(defaultAgent({ ...BASE, piModel: "openai/sample" }), {
    ...OWN,
    pi: true,
    model: "openai/sample",
  });
  assert.deepEqual(defaultAgent({ ...BASE, codexModel: "gpt", codexEffort: "low" }), {
    ...OWN,
    model: "gpt",
    effort: "low",
  });
});

void test("two fallback agents are the same only when every part is", () => {
  assert.equal(sameFallback(CLAUDE, { ...CLAUDE }), true);
  assert.equal(sameFallback(CLAUDE, { ...CLAUDE, model: "claude/sonnet" }), false);
  assert.equal(sameFallback(OWN, { ...OWN, account: "codex-1" }), false);
});
