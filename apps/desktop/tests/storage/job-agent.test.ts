// The agent the person picks for a job search's new applications (T3_FEATURES §8). Made-up data
// only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type AgentChoice, chooseAgent } from "@applycalm/core/agent-choices";
import { searchAgents } from "@applycalm/core/search-agents";
import { addSearch } from "@applycalm/core/searches";
import { askHelper, type PickServices, pickSearchAgent } from "../../src/main/job-agent.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import type { AgentPick } from "../../src/shared/job.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { HelperAsk } from "../../src/shared/helper-calls.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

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
      cliLevels: () => [],
      directModels: new Map(),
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

const CLI_LEVELS = new Map([
  ["claude/opus", ["low", "high"]],
  ["claude/haiku", []],
]);

/** A search whose picks read `settings`, with a tool and OpenCode that list their levels. */
const searching = (
  settings: Settings,
  work: (search: {
    pick: (pick: Partial<AgentPick>) => Promise<boolean>;
    kept: () => Promise<AgentChoice | undefined>;
  }) => Promise<void>,
) =>
  inWorkspace(async (workspace, folder) => {
    const services: PickServices = {
      workspace,
      settings: () => settings,
      agentOf: (picked: AgentChoice | undefined) => runAgent(folder, settings, picked),
      piLevels: () => undefined,
      cliListed: (model) => CLI_LEVELS.has(model),
      cliLevels: (model) => CLI_LEVELS.get(model),
      directModels: new Map([
        [
          "opencode",
          new Map([
            ["openai/sample", ["low", "high"]],
            ["mistral/plain", []],
            ["openai/unread", undefined],
          ]),
        ],
      ]),
    };
    const search = await workspace(addSearch("Backend roles, remote"));
    await work({
      pick: (pick) => pickSearchAgent(services, { search: String(search), ...pick }),
      kept: async () => (await workspace(searchAgents)).get(search),
    });
  });

const claude = (model: string, effort?: string | null) =>
  ({ cli: "claude", model, ...(effort === undefined ? {} : { effort }) }) as const;
const direct = (model: string, effort?: string | null) =>
  ({ openCode: true, model, ...(effort === undefined ? {} : { effort }) }) as const;

void test("a level is kept with a tool's model, and none goes along to another model", () =>
  searching(SETTINGS, async ({ pick, kept }) => {
    await pick(claude("claude/opus"));
    await pick(claude("claude/opus", "high"));
    assert.deepEqual(await kept(), { ...OWN, cliModel: "claude/opus", effort: "high" });
    // The picker offers the level of the model before while the page refreshes.
    assert.equal(await pick(claude("claude/haiku", "high")), false);
    await assert.rejects(pick(claude("claude/opus", "max")), /Unknown reasoning level/);
    assert.deepEqual(await kept(), { ...OWN, cliModel: "claude/opus", effort: "high" });
    await pick(claude("claude/opus", null));
    assert.deepEqual(await kept(), { ...OWN, cliModel: "claude/opus" });
    await pick(claude("claude/opus", "low"));
    await pick(claude("claude/haiku"));
    assert.deepEqual(await kept(), { ...OWN, cliModel: "claude/haiku" });
  }));

void test("a level is kept with a direct model of OpenCode in the same way", () =>
  searching({ ...SETTINGS, directInPicker: true }, async ({ pick, kept }) => {
    await pick(direct("openai/sample"));
    await pick(direct("openai/sample", "low"));
    assert.deepEqual(await kept(), { ...OWN, openCodeModel: "openai/sample", effort: "low" });
    assert.equal(await pick(direct("mistral/plain", "low")), false);
    await assert.rejects(pick(direct("openai/sample", "max")), /Unknown reasoning level/);
    await pick(direct("mistral/plain"));
    assert.deepEqual(await kept(), { ...OWN, openCodeModel: "mistral/plain" });
  }));

void test("a model the person typed for a setup is picked there, at the tool's own level", async () => {
  const id = "claude-00000000-0000-4000-8000-000000000001";
  const typed = { models: [{ id: "claude/typed" }] };
  const settings: Settings = {
    ...SETTINGS,
    directInPicker: true,
    tools: {
      claude: { models: [{ id: "claude/mine" }] },
      opencode: { models: [{ id: "openai/typed" }] },
      pi: { models: [{ id: "openai/typed" }] },
    },
    setups: [{ id, name: "Work", tool: typed }],
  };
  await searching(settings, async ({ pick, kept }) => {
    await pick(claude("claude/mine"));
    assert.deepEqual(await kept(), { ...OWN, cliModel: "claude/mine" });
    await assert.rejects(pick(claude("claude/mine", "high")), /Unknown reasoning level/);
    await assert.rejects(pick(claude("claude/typed")), /Unknown provider model/);
    await pick({ ...claude("claude/typed"), account: id });
    assert.deepEqual(await kept(), { ...OWN, account: id, cliModel: "claude/typed" });
    await pick(direct("openai/typed"));
    assert.deepEqual(await kept(), { ...OWN, openCodeModel: "openai/typed" });
    await pick({ pi: true, model: "openai/typed" });
    assert.deepEqual(await kept(), { ...OWN, piModel: "openai/typed" });
    await assert.rejects(pick({ pi: true, model: "openai/other" }), /Unknown Pi model/);
  });
});

void test("picking Settings' model takes the level saved for it, unless the model lost it", async () => {
  await searching(
    { ...SETTINGS, cliModel: "claude/opus", cliEffort: "high" },
    async ({ pick, kept }) => {
      await pick(claude("claude/haiku"));
      await pick(claude("claude/opus"));
      assert.deepEqual(await kept(), { ...OWN, cliModel: "claude/opus", effort: "high" });
    },
  );
  await searching(
    { ...SETTINGS, cliModel: "claude/opus", cliEffort: "max" },
    async ({ pick, kept }) => {
      await pick(claude("claude/opus"));
      assert.deepEqual(await kept(), { ...OWN, cliModel: "claude/opus" });
    },
  );
  await searching(
    { ...SETTINGS, openCode: { source: "direct", model: "openai/sample", effort: "high" } },
    async ({ pick, kept }) => {
      await pick(direct("openai/sample"));
      assert.deepEqual(await kept(), { ...OWN, openCodeModel: "openai/sample", effort: "high" });
    },
  );
  // The turn checks a level that no list could confirm yet.
  await searching(
    { ...SETTINGS, openCode: { source: "direct", model: "openai/unread", effort: "high" } },
    async ({ pick, kept }) => {
      await pick(direct("openai/unread"));
      assert.deepEqual(await kept(), { ...OWN, openCodeModel: "openai/unread", effort: "high" });
    },
  );
});

void test("an ask on a model or an account that is gone by now says so and asks no one", () =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await setup(workspace, folder, () => fakeHarness([]));
    const services: Parameters<typeof askHelper>[0] = {
      workspace,
      settings: () => ({ ...SETTINGS, directInPicker: true }),
      agentOf: (picked: AgentChoice | undefined) => runAgent(folder, SETTINGS, picked),
      // Settings empties the lists of Pi and OpenCode while it reads them again.
      piLevels: () => undefined,
      cliListed: () => false,
      cliLevels: () => undefined,
      directModels: new Map([["opencode", new Map()]]),
      runs: { askHelper: () => assert.fail("asked a helper") },
    };
    const ask = (agent: HelperAsk["agent"], to: string) =>
      askHelper(services, { application: String(application), text: "Check it", agent, to });
    assert.equal(await ask({ cli: "claude", model: "claude/gone" }, "claude"), "changed");
    assert.equal(await ask({ pi: true, model: "openai/gone" }, "openai"), "changed");
    assert.equal(await ask({ openCode: true, model: "openai/gone" }, "openai"), "changed");
    const account = { account: "codex-2", model: null, effort: null, serviceTier: null };
    assert.equal(await ask(account, "codex-2"), "changed");
    // The application's own account was removed, so another model of it is no agent either.
    const removed = "codex-1d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07";
    await workspace(chooseAgent(application, { ...account, account: removed }));
    assert.equal(await ask({ model: "gpt-sample" }, "codex:own"), "changed");
    assert.equal(await ask({ model: "gpt-sample" }, `codex:${removed}`), "changed");
    // A pick no page can make still fails as it did.
    await assert.rejects(ask({ cli: "claude", model: "grok/gone" }, "claude"), /Invalid provider/);
  }));
