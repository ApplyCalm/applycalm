// The agent picked in a message box starts new applications and CV imports from then on, as T3
// Code's sticky model. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type AgentChoice, agentChoiceOf, chooseAgent } from "@applycalm/core/agent-choices";
import { addApplication } from "@applycalm/core/applications";
import { startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { pickAgent, pickNewAgent, type StickyServices } from "../../src/main/job-agent.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { defaultAgent } from "../../src/shared/fallback.ts";
import type { Agent } from "../../src/shared/job.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

const WORK = { id: "codex-1d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07", name: "Work" };
const SETUP = { id: "claude-00000000-0000-4000-8000-000000000001", name: "Work" };
const CODEX: Settings = {
  language: "en",
  appearance: "light",
  codexModel: "gpt-made-up",
  codexAccounts: [WORK],
  setups: [SETUP],
  directInPicker: true,
};
const OWN: Agent = { account: null, model: null, effort: null, serviceTier: null };
const OPUS = { cli: "claude", model: "claude/opus" } as const;

interface Desk {
  readonly services: StickyServices;
  readonly now: () => Settings;
  readonly workspace: Workspace;
  /** An application with a run, which follows Settings. */
  readonly application: number;
  readonly pick: (change: object) => Promise<boolean>;
}

const desk = (first: Settings, work: (made: Desk) => Promise<void>) =>
  inWorkspace(async (workspace, folder) => {
    let settings = first;
    const { application } = await setup(workspace, folder, () => fakeHarness([]));
    const services: StickyServices = {
      workspace,
      settings: () => settings,
      editSettings: async (apply) => (settings = apply(settings)),
      agentOf: (picked: AgentChoice | undefined) => runAgent(folder, settings, picked),
      piLevels: () => new Map([["openai/sample", ["low", "high"]]]),
      cliListed: (model) => model === "claude/opus" || model === "claude/haiku",
      cliLevels: () => ["low", "high"],
      directModels: new Map([["opencode", new Map([["mistral/sample", ["low"]]])]]),
    };
    const pick = (change: object) =>
      pickAgent(
        { ...services, changed: () => undefined },
        {
          application: String(application),
          ...change,
        },
      );
    await work({ services, now: () => settings, workspace, application, pick });
  });

void test("a pick in an application starts new applications and imports from then on", () =>
  desk(CODEX, async ({ now, pick }) => {
    assert.equal(await pick(OPUS), true);
    assert.deepEqual(defaultAgent(now()), { ...OWN, ...OPUS });
    await pick({ ...OPUS, effort: "high" });
    assert.deepEqual(defaultAgent(now()), { ...OWN, ...OPUS, effort: "high" });
    await pick({ ...OPUS, account: SETUP.id });
    assert.deepEqual(defaultAgent(now()), { ...OWN, ...OPUS, account: SETUP.id });
    await pick({ openCode: true, model: "mistral/sample" });
    assert.deepEqual(defaultAgent(now()), { ...OWN, openCode: true, model: "mistral/sample" });
    await pick({ account: WORK.id, model: "gpt-other" });
    assert.deepEqual(defaultAgent(now()), { ...OWN, account: WORK.id, model: "gpt-other" });
    // The rest of the settings stays as it was.
    const { codexAccounts, setups, language } = now();
    assert.deepEqual(
      { codexAccounts, setups, language },
      {
        codexAccounts: [WORK],
        setups: [SETUP],
        language: "en",
      },
    );
  }));

const SECOND = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://orchard-lane.example/jobs/8",
  status: "in_progress",
} as const;

void test("a pick leaves the applications at work with the agent they had", () =>
  desk({ ...CODEX, codexEffort: "low" }, async (made) => {
    const { workspace, services, now, pick, application } = made;
    await workspace(startRun(application, "codex"));
    const second = String(await workspace(addApplication(SECOND)));
    await pickAgent({ ...services, changed: () => undefined }, { application: second, ...OPUS });
    assert.deepEqual(defaultAgent(now()), { ...OWN, ...OPUS });
    const kept = { ...OWN, model: "gpt-made-up", effort: "low" };
    assert.deepEqual(await workspace(agentChoiceOf(application)), kept);
    // A level is of the model it was pressed for, which new applications do not start with now.
    assert.equal(await pick({ effort: "high" }), true);
    assert.deepEqual(await workspace(agentChoiceOf(application)), { ...kept, effort: "high" });
    assert.deepEqual(defaultAgent(now()), { ...OWN, ...OPUS });
  }));

void test("a pick that Settings has already writes nothing, and a refused one changes nothing", () =>
  desk({ ...CODEX, cliModel: "claude/opus" }, async ({ now, pick }) => {
    const before = now();
    await pick(OPUS);
    assert.equal(now(), before);
    await assert.rejects(pick({ cli: "claude", model: "claude/unlisted" }));
    assert.equal(await pick({ serviceTier: "fast" }), false);
    assert.equal(now(), before);
  }));

void test("no new application starts on an account that was removed", () =>
  desk(CODEX, async ({ workspace, application, now, pick }) => {
    const removed = "codex-3d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07";
    await workspace(chooseAgent(application, { ...OWN, account: removed }));
    await pick({ model: "gpt-other" });
    assert.deepEqual(defaultAgent(now()), { ...OWN, model: "gpt-made-up" });
  }));

void test("Pi and OpenCode stay in the agent menu once another agent is picked", () =>
  desk({ language: "en", appearance: "light", piModel: "openai/sample" }, async ({ now, pick }) => {
    await pick(OPUS);
    assert.equal(now().piModel, undefined);
    assert.equal(now().piInPicker, true);
  }));

void test("a model picked again takes the level it had as the person left it", () =>
  desk({ ...CODEX, piInPicker: true }, async ({ now, pick }) => {
    const pi = { pi: true, model: "openai/sample" } as const;
    await pick(OPUS);
    await pick({ ...OPUS, effort: "high" });
    await pick(pi);
    await pick({ ...pi, effort: "low" });
    await pick(OPUS);
    assert.deepEqual(defaultAgent(now()), { ...OWN, ...OPUS, effort: "high" });
    await pick({ ...OPUS, account: SETUP.id });
    assert.equal(defaultAgent(now()).effort, null, "another account has levels of its own");
    await pick(pi);
    assert.deepEqual(defaultAgent(now()), { ...OWN, ...pi, effort: "low" });
    // The tool's own level is remembered too, in place of the one before.
    await pick({ ...pi, effort: null });
    await pick(OPUS);
    await pick(pi);
    assert.deepEqual(defaultAgent(now()), { ...OWN, ...pi });
  }));

void test("a pick for a new application answers with the agent the page then shows", () =>
  desk(CODEX, async ({ services, now }) => {
    const shown = defaultAgent(now());
    const opus = { ...OWN, ...OPUS };
    assert.deepEqual(await pickNewAgent(services, { shown, ...OPUS }), opus);
    assert.deepEqual(defaultAgent(now()), opus);
    // A page that shows a job search's own agent changes the level of that one alone.
    const haiku = { ...OWN, cli: "claude", model: "claude/haiku" } as const;
    const pressed = { cli: "claude", model: "claude/haiku", effort: "low" } as const;
    assert.deepEqual(await pickNewAgent(services, { shown: haiku, ...pressed }), {
      ...haiku,
      effort: "low",
    });
    assert.deepEqual(defaultAgent(now()), opus);
    // The page still showed Codex as the person pressed a level of Claude's.
    assert.equal(await pickNewAgent(services, { shown, ...OPUS, effort: "high" }), null);
    assert.deepEqual(defaultAgent(now()), opus);
  }));
