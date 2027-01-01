// The fallback agent of Settings, as its picker makes it. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultAgent, fallbackAfter, pickedOn, sameFallback } from "../../src/shared/fallback.ts";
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
  const opus = { cli: "claude", model: "claude/opus" } as const;
  assert.deepEqual(pickedOn(CLAUDE, { ...opus, effort: "low" }), { ...CLAUDE, effort: "low" });
  assert.deepEqual(pickedOn(CLAUDE, { cli: "claude", model: "claude/sonnet" }), {
    ...CLAUDE,
    model: "claude/sonnet",
    effort: null,
  });
});

void test("a pick of a part of Codex keeps the rest", () => {
  const work: Agent = { ...OWN, model: "gpt-made-up", effort: "low" };
  assert.deepEqual(pickedOn(work, { effort: "high" }), { ...work, effort: "high" });
  const other = { account: "codex-1", model: null };
  assert.deepEqual(pickedOn(work, other), { ...work, ...other });
});

const saved = (fallback?: Agent): Settings => (fallback ? { ...BASE, fallback } : BASE);

void test("a level or a speed changes only the agent it was pressed for", () => {
  const work: Agent = { ...OWN, account: "codex-1", model: "gpt-made-up" };
  const opus = { cli: "claude", model: "claude/opus" } as const;
  // Another agent was picked first, and its save had not come back as the level was pressed.
  assert.equal(fallbackAfter(saved(CLAUDE), work, { effort: "high" }), undefined);
  assert.equal(fallbackAfter(saved(CLAUDE), work, { serviceTier: "fast" }), undefined);
  assert.equal(fallbackAfter(saved(work), CLAUDE, { ...opus, effort: "low" }), undefined);
  assert.equal(
    fallbackAfter(saved({ ...work, model: "gpt-other" }), work, { effort: "high" }),
    undefined,
  );
  assert.equal(fallbackAfter(saved(), OWN, { effort: "high" }), undefined);
  // A speed saved in between is a part of the same agent, and stays.
  const fast = { ...work, serviceTier: "fast" };
  assert.deepEqual(fallbackAfter(saved(fast), work, { effort: "high" }), {
    ...fast,
    effort: "high",
  });
  assert.deepEqual(fallbackAfter(saved(work), work, opus), { ...CLAUDE, effort: null });
  assert.deepEqual(fallbackAfter(saved(), OWN, opus), { ...CLAUDE, effort: null });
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
  assert.equal(sameFallback(OWN, { ...OWN, effort: "low" }), false);
  assert.equal(sameFallback(OWN, { ...OWN, serviceTier: "fast" }), false);
});
