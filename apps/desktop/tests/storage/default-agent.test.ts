// The agent picked in a message box starts new applications and CV imports from then on, as T3
// Code's sticky model. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type AgentChoice, agentChoiceOf, chooseAgent } from "@applycalm/core/agent-choices";
import { addApplication } from "@applycalm/core/applications";
import { startRun } from "@applycalm/core/runs";
import { changeSearchAgent } from "@applycalm/core/search-agents";
import { addSearch } from "@applycalm/core/searches";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { keepingFollowers } from "../../src/main/default-agent.ts";
import { agentPicks, type StickyServices } from "../../src/main/job-agent.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import {
  mergeSettings,
  type SettingsKeeper,
  settingsKeeper,
} from "../../src/main/settings-store.ts";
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
  readonly picks: ReturnType<typeof agentPicks>;
  readonly now: () => Settings;
  readonly edit: SettingsKeeper["edit"];
  /** Whether the settings were saved since the start. */
  readonly saved: () => boolean;
  readonly workspace: Workspace;
  /** An application with a run, which follows Settings. */
  readonly application: number;
  readonly pick: (change: object) => Promise<boolean | void>;
}

/** The page's notice of a failed pick, which is an error of the test here. */
const actionFailed = (error: unknown) => {
  throw error;
};

/** `between` changes the settings while a pick is under way, once it has read them. */
const desk = (
  first: Settings,
  work: (made: Desk) => Promise<void>,
  between?: (settings: Settings) => Settings,
) =>
  inWorkspace(async (workspace, folder) => {
    const file = join(folder, "settings.json");
    const { current, edit } = settingsKeeper(file, first);
    const { application } = await setup(workspace, folder, () => fakeHarness([]));
    const services: StickyServices = {
      workspace,
      settings: current,
      editSettings: async (apply, stand) => {
        if (between) await edit(between);
        return edit(apply, stand);
      },
      agentOf: (picked: AgentChoice | undefined) => runAgent(folder, current(), picked),
      piLevels: () => new Map([["openai/sample", ["low", "high"]]]),
      cliListed: (model) => model === "claude/opus" || model === "claude/haiku",
      cliLevels: () => ["low", "high"],
      directModels: new Map([["opencode", new Map([["mistral/sample", ["low"]]])]]),
    };
    const picks = agentPicks({ ...services, changed: () => undefined, actionFailed });
    const pick = (change: object) =>
      picks.inApplication({ application: String(application), ...change });
    const saved = () => existsSync(file);
    await work({ picks, now: current, edit, saved, workspace, application, pick });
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
    const { workspace, picks, now, pick, application } = made;
    await workspace(startRun(application, "codex"));
    const second = String(await workspace(addApplication(SECOND)));
    await picks.inApplication({ application: second, ...OPUS });
    assert.deepEqual(defaultAgent(now()), { ...OWN, ...OPUS });
    const kept = { ...OWN, model: "gpt-made-up", effort: "low" };
    assert.deepEqual(await workspace(agentChoiceOf(application)), kept);
    // A level is of the model it was pressed for, which new applications do not start with now.
    assert.equal(await pick({ effort: "high" }), true);
    assert.deepEqual(await workspace(agentChoiceOf(application)), { ...kept, effort: "high" });
    assert.deepEqual(defaultAgent(now()), { ...OWN, ...OPUS });
  }));

void test("a pick that Settings has already writes nothing, and a refused one changes nothing", () =>
  desk({ ...CODEX, cliModel: "claude/opus" }, async ({ now, saved, pick }) => {
    await pick(OPUS);
    await assert.rejects(pick({ cli: "claude", model: "claude/unlisted" }));
    assert.equal(await pick({ serviceTier: "fast" }), false);
    assert.equal(saved(), false);
    assert.deepEqual(now(), { ...CODEX, cliModel: "claude/opus" });
    await pick({ cli: "claude", model: "claude/haiku" });
    assert.equal(saved(), true);
  }));

void test("no new application starts on an account that was removed", () =>
  desk(CODEX, async ({ workspace, application, now, pick }) => {
    const removed = "codex-3d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07";
    await workspace(chooseAgent(application, { ...OWN, account: removed }));
    await pick({ model: "gpt-other" });
    assert.deepEqual(defaultAgent(now()), { ...OWN, model: "gpt-made-up" });
  }));

void test("Pi and OpenCode stay in the agent menu once another agent is picked", async () => {
  const look = { language: "en", appearance: "light" } as const;
  await desk({ ...look, piModel: "openai/sample" }, async ({ now, pick }) => {
    await pick(OPUS);
    const { piModel, piInPicker, directInPicker } = now();
    assert.deepEqual([piModel, piInPicker, directInPicker], [undefined, true, undefined]);
  });
  const openCode = { source: "direct", model: "mistral/sample" } as const;
  await desk({ ...look, openCode }, async ({ now, pick }) => {
    await pick(OPUS);
    const { openCode: left, piInPicker, directInPicker } = now();
    assert.deepEqual([left, piInPicker, directInPicker], [undefined, undefined, true]);
  });
});

void test("two quick picks both count, for the application and for new ones", () =>
  desk(CODEX, async ({ workspace, application, now, pick, picks }) => {
    await Promise.all([pick(OPUS), pick({ ...OPUS, effort: "high" })]);
    assert.deepEqual(defaultAgent(now()), { ...OWN, ...OPUS, effort: "high" });
    const kept = { ...OWN, cliModel: OPUS.model, effort: "high" };
    assert.deepEqual(await workspace(agentChoiceOf(application)), kept);
    const shown = defaultAgent(now());
    // A level of Codex pressed on a page that shows Claude by now goes nowhere.
    assert.equal(await picks.forNew({ shown, effort: "low" }), null);
    assert.deepEqual(defaultAgent(now()), shown);
  }));

void test("Codex picked again has its model, level and speed, and each of its models has its own", () =>
  desk({ ...CODEX, codexEffort: "high", codexServiceTier: "fast" }, async ({ now, pick }) => {
    const first = { ...OWN, model: "gpt-made-up", effort: "high", serviceTier: "fast" };
    await pick(OPUS);
    // The account alone, as its row in the menu picks it.
    await pick({ account: null });
    assert.deepEqual(defaultAgent(now()), first);
    await pick({ account: null, model: "gpt-other" });
    await pick({ effort: "low" });
    await pick({ serviceTier: null });
    await pick({ account: null, model: "gpt-made-up" });
    assert.deepEqual(defaultAgent(now()), first);
    await pick(OPUS);
    await pick({ account: null, model: "gpt-other" });
    assert.deepEqual(defaultAgent(now()), { ...OWN, model: "gpt-other", effort: "low" });
    // Codex's own model is one of them, and picking it by its row takes no saved one instead.
    await pick({ account: null, model: null });
    assert.equal(defaultAgent(now()).model, null);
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
  desk(CODEX, async ({ picks, now }) => {
    const shown = defaultAgent(now());
    const opus = { ...OWN, ...OPUS };
    assert.deepEqual(await picks.forNew({ shown, ...OPUS }), opus);
    assert.deepEqual(defaultAgent(now()), opus);
    // A page that shows a job search's own agent changes the level of that one alone.
    const haiku = { ...OWN, cli: "claude", model: "claude/haiku" } as const;
    const pressed = { cli: "claude", model: "claude/haiku", effort: "low" } as const;
    assert.deepEqual(await picks.forNew({ shown: haiku, ...pressed }), {
      ...haiku,
      effort: "low",
    });
    assert.deepEqual(defaultAgent(now()), opus);
    // The page still showed Codex as the person pressed a level of Claude's.
    assert.equal(await picks.forNew({ shown, ...OPUS, effort: "high" }), null);
    assert.deepEqual(defaultAgent(now()), opus);
  }));

void test("a pick is decided on the settings of its own turn", async () => {
  const opus = { ...OWN, ...OPUS };
  // A newer pick took the place of the model the level was pressed for.
  await desk(
    CODEX,
    async ({ now, pick }) => {
      await pick({ effort: "high" });
      assert.deepEqual(defaultAgent(now()), opus);
    },
    (settings) => ({ ...settings, cliModel: "claude/opus" }),
  );
  // The person removed the account as its model was picked.
  await desk(
    CODEX,
    async ({ now, pick }) => {
      await pick({ account: WORK.id, model: "gpt-other" });
      assert.deepEqual(defaultAgent(now()), { ...OWN, model: "gpt-made-up" });
      assert.equal(now().codexAccount, undefined);
    },
    (settings) => ({ ...settings, codexAccounts: [] }),
  );
});

void test("a page's agent is no stored pick: what no list offers is not saved with it", () =>
  desk(CODEX, async ({ picks, now, saved }) => {
    const shown = { ...OWN, cli: "claude", model: "claude/unlisted", effort: "max" } as const;
    const level = { cli: "claude", model: "claude/unlisted", effort: null } as const;
    await assert.rejects(picks.forNew({ shown, ...level }));
    await assert.rejects(picks.forNew({ shown, cli: "claude", model: "claude/unlisted" }));
    assert.equal(await picks.forNew({ shown }), null);
    assert.equal(saved(), false);
    assert.deepEqual(defaultAgent(now()), { ...OWN, model: "gpt-made-up" });
  }));

void test("the model in use picked again keeps its level, and starts new applications", () =>
  desk(CODEX, async ({ workspace, application, picks, now, pick }) => {
    const mine = { account: null, model: null, effort: "high", serviceTier: null } as const;
    await workspace(chooseAgent(application, { ...mine, cliModel: "claude/opus" }));
    await pick(OPUS);
    assert.deepEqual(defaultAgent(now()), { ...OWN, ...OPUS, effort: "high" });
    const second = String(await workspace(addApplication(SECOND)));
    await workspace(chooseAgent(Number(second), { ...mine, piModel: "openai/sample" }));
    await picks.inApplication({ application: second, pi: true, model: "openai/sample" });
    const pi = { ...OWN, pi: true, model: "openai/sample", effort: "high" };
    assert.deepEqual(defaultAgent(now()), pi);
  }));

void test("the model in use picked again keeps its tool's own level, whatever Settings remember", () =>
  desk({ ...CODEX, piInPicker: true }, async ({ workspace, application, now, pick }) => {
    const pi = { pi: true, model: "openai/sample" } as const;
    const direct = { openCode: true, model: "mistral/sample" } as const;
    // The application follows Settings no more, and has each model at its tool's own level.
    const own = { account: null, model: null, effort: null, serviceTier: null } as const;
    const uses = [
      { choice: { ...own, cliModel: OPUS.model }, again: OPUS, level: "high" },
      { choice: { ...own, piModel: pi.model }, again: pi, level: "low" },
      { choice: { ...own, openCodeModel: direct.model }, again: direct, level: "low" },
    ];
    for (const { choice, again, level } of uses) {
      await pick(again);
      await pick({ ...again, effort: level });
      await workspace(chooseAgent(application, choice));
      await pick(again);
      assert.equal((await workspace(agentChoiceOf(application)))?.effort, null, again.model);
      assert.deepEqual(defaultAgent(now()), { ...OWN, ...again });
    }
  }));

void test("a provider taken out of the menu while it was the usual agent stays out", async () => {
  const look = { language: "en", appearance: "light" } as const;
  const pi = { ...look, piModel: "openai/sample", piInPicker: false };
  await desk(pi, async ({ now, pick }) => {
    await pick(OPUS);
    assert.deepEqual([now().piModel, now().piInPicker], [undefined, false]);
  });
  const openCode = { source: "direct", model: "mistral/sample" } as const;
  await desk({ ...look, openCode, directInPicker: false }, async ({ now, pick }) => {
    await pick(OPUS);
    assert.deepEqual([now().openCode, now().directInPicker], [undefined, false]);
  });
});

void test("a pick that nothing kept answers so, and pins no application to an agent", async () => {
  await desk(
    CODEX,
    async ({ workspace, application, now, picks }) => {
      await workspace(startRun(application, "codex"));
      const shown = defaultAgent(now());
      const gone = { shown, account: WORK.id, model: "gpt-other" };
      assert.equal(await picks.forNew(gone), null);
      assert.deepEqual(defaultAgent(now()), shown);
      assert.equal(await workspace(agentChoiceOf(application)), undefined);
    },
    (settings) => ({ ...settings, codexAccounts: [] }),
  );
  // Another pick became the usual agent before this level was kept, so the page is answered so.
  await desk(
    CODEX,
    async ({ workspace, application, now, picks }) => {
      await workspace(startRun(application, "codex"));
      const shown = defaultAgent(now());
      assert.equal(await picks.forNew({ shown, effort: "high" }), null);
      assert.deepEqual(defaultAgent(now()), { ...OWN, ...OPUS });
      assert.equal(await workspace(agentChoiceOf(application)), undefined);
    },
    (settings) => ({ ...settings, cliModel: "claude/opus" }),
  );
});

void test("a job search's own agent off the menu still takes a level it has, and refuses one it lost", () =>
  desk(CODEX, async ({ workspace, picks, now }) => {
    const search = await workspace(addSearch("Backend roles, remote"));
    const own = { account: null, model: null, effort: null, serviceTier: null } as const;
    await workspace(changeSearchAgent(search, {}, () => ({ ...own, cliModel: "claude/retired" })));
    const pi = await workspace(addSearch("Design roles"));
    await workspace(changeSearchAgent(pi, {}, () => ({ ...own, piModel: "openai/sample" })));
    const level = { cli: "claude", model: "claude/retired", effort: "high" } as const;
    const shown = { ...OWN, cli: "claude", model: "claude/retired" } as const;
    assert.deepEqual(await picks.forNew({ shown, ...level }), { ...shown, effort: "high" });
    await assert.rejects(picks.forNew({ shown, ...level, effort: "max" }), /Unknown reasoning/);
    // Pi is off the menu here.
    const { directInPicker: _direct, ...settings } = now();
    assert.equal(settings.piInPicker, undefined);
    const onPi = { ...OWN, pi: true, model: "openai/sample" } as const;
    const pressed = { pi: true, model: "openai/sample", effort: "low" } as const;
    assert.deepEqual(await picks.forNew({ shown: onPi, ...pressed }), { ...onPi, effort: "low" });
    assert.deepEqual(defaultAgent(now()), { ...OWN, model: "gpt-made-up" });
  }));

const setUp = (settings: Settings) => mergeSettings(settings, { cliModel: "claude/opus" });

void test("a choice made in Settings leaves the applications at work with the agent they had", () =>
  desk(CODEX, async ({ workspace, application, edit, now }) => {
    await workspace(startRun(application, "codex"));
    // One that names no other agent pins nothing.
    await edit(keepingFollowers(workspace, (settings) => ({ ...settings, appearance: "dark" })));
    assert.equal(await workspace(agentChoiceOf(application)), undefined);
    await edit(keepingFollowers(workspace, setUp));
    assert.deepEqual(defaultAgent(now()), { ...OWN, ...OPUS });
    assert.deepEqual(await workspace(agentChoiceOf(application)), { ...OWN, model: "gpt-made-up" });
  }));
