// The agent the person picks for a job search's new applications (T3_FEATURES §8). Made-up data
// only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentChoice } from "@applycalm/core/agent-choices";
import { searchAgents } from "@applycalm/core/search-agents";
import { addSearch } from "@applycalm/core/searches";
import { type PickServices, pickSearchAgent } from "../../src/main/job-agent.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { inWorkspace } from "./job-run-setup.ts";

const SETTINGS: Settings = {
  language: "en",
  appearance: "light",
  codexModel: "gpt-made-up",
  piInPicker: true,
};
const OWN = { account: null, model: null, effort: null, serviceTier: null };

void test("a pick for a search keeps the parts before it, and changes no other search", () =>
  inWorkspace(async (workspace, folder) => {
    const services: PickServices = {
      workspace,
      settings: () => SETTINGS,
      agentOf: (picked: AgentChoice | undefined) => runAgent(folder, SETTINGS, picked),
      piLevels: () => new Map([["openai/sample", ["low", "high"]]]),
      cliListed: (model) => model === "claude/sample",
      directModels: {},
    };
    const search = await workspace(addSearch("Backend roles, remote"));
    await workspace(addSearch("Maps in Leeds"));
    const at = { search: String(search) };
    const kept = async () => [...(await workspace(searchAgents))];

    assert.equal(await pickSearchAgent(services, { ...at, effort: "high" }), true);
    // The model stays the one Settings showed as the person picked the level.
    assert.deepEqual(await kept(), [[search, { ...OWN, model: "gpt-made-up", effort: "high" }]]);
    await pickSearchAgent(services, { ...at, pi: true, model: "openai/sample" });
    await pickSearchAgent(services, { ...at, pi: true, model: "openai/sample", effort: "low" });
    assert.deepEqual(await kept(), [[search, { ...OWN, piModel: "openai/sample", effort: "low" }]]);
    await pickSearchAgent(services, { ...at, cli: "claude", model: "claude/sample" });
    assert.deepEqual(await kept(), [[search, { ...OWN, cliModel: "claude/sample" }]]);
    // A level clicked in a list the picker no longer shows changes nothing.
    assert.equal(await pickSearchAgent(services, { ...at, effort: "low" }), false);
    await assert.rejects(
      pickSearchAgent(services, { ...at, cli: "claude", model: "claude/unlisted" }),
    );
    assert.deepEqual(await kept(), [[search, { ...OWN, cliModel: "claude/sample" }]]);
  }));
