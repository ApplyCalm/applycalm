// The AI a new application starts with, in a job search or in none. Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Agent } from "../../src/shared/job.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { searchModelOf, shownAgentOf, startsWith } from "../../src/shared/shown-agent.ts";

const PI: Settings = { language: "en", appearance: "light", piModel: "openai/sample" };
const CODEX: Agent = { account: null, model: null, effort: "high", serviceTier: null };
const search = (agent: Agent, ownAgent = true) => ({
  id: "1",
  name: "Maps",
  agent,
  ownAgent,
  look: null,
});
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

void test("a retry names the model of an agent that would search for a job named in words", () => {
  const claude: Agent = { ...CODEX, cli: "claude", model: "claude/sample" };
  assert.equal(searchModelOf(claude, null), "claude/sample");
  assert.equal(searchModelOf(claude, "https://orchard-lane.example/jobs/1"), null);
  assert.equal(searchModelOf({ ...CODEX, model: "gpt-made-up" }, null), null);
  const direct: Agent = { ...CODEX, openCode: true, model: "mistral/sample" };
  assert.equal(searchModelOf(direct, null), "mistral/sample");
});
