// The AI a new application starts with, in a job search or in none. Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Agent } from "../../src/shared/job.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { shownAgentOf, startsWith } from "../../src/shared/shown-agent.ts";

const PI: Settings = { language: "en", appearance: "light", piModel: "openai/sample" };
const CODEX: Agent = { account: null, model: null, effort: "high", serviceTier: null };
const search = (agent: Agent, ownAgent = true) => ({ id: "1", name: "Maps", agent, ownAgent });
const shown = (agent: Partial<Agent>) =>
  shownAgentOf(startsWith(PI, search({ ...CODEX, ...agent })));

void test("a search with no agent of its own starts with the one in Settings", () => {
  assert.equal(startsWith(PI, undefined), PI);
  assert.equal(startsWith(PI, search(CODEX, false)), PI);
});

void test("a search's own agent stands in place of the one in Settings", () => {
  assert.deepEqual(shown({}), { provider: "codex", model: null });
  assert.deepEqual(shown({ model: "gpt-made-up" }), { provider: "codex", model: null });
  assert.deepEqual(shown({ pi: true, model: "openai/other" }), {
    provider: "pi",
    model: "openai/other",
  });
  assert.deepEqual(shown({ openCode: true, model: "mistral/sample" }), {
    provider: "opencode",
    model: "mistral/sample",
  });
  assert.deepEqual(shown({ cli: "claude", model: "claude/sample" }), {
    provider: "claude",
    model: "claude/sample",
  });
});
