// The agent of new applications and CV imports is the one last picked in a message box, as T3
// Code's sticky model (composerDraftStore.ts, setStickyModelSelection).
import { isDeepStrictEqual } from "node:util";
import { type AgentChoice, keepForFollowers } from "@applycalm/core/agent-choices";
import { defaultAgent, sameFallback, sameModel } from "../shared/fallback.ts";
import type { Agent, AgentPick } from "../shared/job.ts";
import { levelKey, rememberedTraits } from "../shared/model-levels.ts";
import { parseSettings, type Settings } from "../shared/settings.ts";
import { settingsSetup, setupNamed } from "../shared/setups.ts";
import { chooseAccount } from "./codex-accounts.ts";
import { choiceOfShown, type RunAgent, shownAgent } from "./run-agent.ts";
import type { SettingsKeeper } from "./settings-store.ts";
import type { Workspace } from "./workspace.ts";

export interface DefaultServices {
  readonly workspace: Workspace;
  readonly agentOf: (picked: AgentChoice | undefined) => RunAgent;
  readonly editSettings: SettingsKeeper["edit"];
}

/** The level of a provider other than Codex, which has no speeds. */
export const rememberedLevel = (settings: Settings, setup: string, model: string) =>
  rememberedTraits(settings, setup, model)?.effort ?? undefined;

/** The levels to remember once `settings` start new applications with another model than now. */
function levelsAfter(settings: Settings): NonNullable<Settings["levels"]> {
  const { account, model, effort, serviceTier, pi, openCode, cli } = defaultAgent(settings);
  const provider = pi ? "pi" : openCode ? "opencode" : (cli ?? "codex");
  return { ...settings.levels, [levelKey(account ?? provider, model)]: { effort, serviceTier } };
}

/** `settings` with `choice` of Codex, on the account it names. */
function onCodex(settings: Settings, { account, model, effort, serviceTier }: AgentChoice) {
  const {
    codexModel: _model,
    codexEffort: _effort,
    codexServiceTier: _speed,
    ...rest
  } = chooseAccount(settings, account);
  return {
    ...rest,
    ...(model === null ? {} : { codexModel: model }),
    ...(effort === null ? {} : { codexEffort: effort }),
    ...(serviceTier === null ? {} : { codexServiceTier: serviceTier }),
  };
}

/** `settings` with `choice` of another provider. What is saved for Codex stays. */
function onTool(settings: Settings, choice: AgentChoice) {
  const { account, piModel, openCodeModel: model, cliModel } = choice;
  const effort = choice.effort ?? undefined;
  const rest = chooseAccount(settings, settingsSetup(settings, "codex"));
  const setup = account === null ? {} : { agentSetup: account };
  if (piModel !== undefined)
    return { ...rest, ...setup, piModel, ...(effort ? { piEffort: effort } : {}) };
  if (cliModel !== undefined)
    return { ...rest, ...setup, cliModel, ...(effort ? { cliEffort: effort } : {}) };
  return {
    ...rest,
    ...setup,
    openCode: { source: "direct", model, ...(effort ? { effort } : {}) },
  };
}

/** The settings whose new applications start with `choice`, or the same ones when they do already. */
function startingWith(settings: Settings, choice: AgentChoice): Settings {
  const { piModel, openCodeModel, cliModel } = choice;
  const next =
    (piModel ?? openCodeModel ?? cliModel) === undefined
      ? onCodex(settings, choice)
      : onTool(settings, choice);
  const picked = parseSettings(next);
  if (sameModel(defaultAgent(settings), defaultAgent(picked)))
    return isDeepStrictEqual(picked, settings) ? settings : picked;
  return {
    ...picked,
    levels: levelsAfter(settings),
    // The agent menu lists Pi and OpenCode while one is the usual agent, and goes on to, unless the
    // person took it out meanwhile.
    ...(settings.piModel === undefined ? {} : { piInPicker: settings.piInPicker ?? true }),
    ...(settings.openCode === undefined ? {} : { directInPicker: settings.directInPicker ?? true }),
  };
}

/**
 * `apply`, as an edit of the settings that can name another usual agent. Each application that
 * follows Settings first gets the agent it follows, so its details go to no other provider, and only
 * where the edit does change the usual agent.
 */
export const keepingFollowers =
  (workspace: Workspace, apply: (settings: Settings) => Settings) =>
  async (settings: Settings): Promise<Settings> => {
    const next = apply(settings);
    const now = defaultAgent(settings);
    if (!sameFallback(now, defaultAgent(next)))
      await workspace(keepForFollowers(choiceOfShown(now)));
    return next;
  };

/** How far a pick went: new applications start with it, it is for its own one, or nothing kept it. */
export type Kept = "usual" | "here" | "gone";

/** How far a pick of `change`, which made the agent `next`, goes on the settings saved now. */
function reachOf(settings: Settings, next: Agent, change: Omit<AgentPick, "application">): Kept {
  // Nothing new starts on an account the person removed. Its own application asks what to do.
  if (next.account !== null && setupNamed(settings, next.account) === undefined) return "gone";
  const part = change.effort !== undefined || change.serviceTier !== undefined;
  return part && !sameModel(defaultAgent(settings), next) ? "here" : "usual";
}

/**
 * Starts new applications and CV imports with `choice`, which the person made by picking `change`.
 * As in T3 Code, a level or a speed is of the model it was pressed for, so new applications take it
 * only when they start with that model. All of it is decided in the settings' own turn.
 */
export async function startNewWith(
  { workspace, agentOf, editSettings }: DefaultServices,
  choice: AgentChoice,
  change: Omit<AgentPick, "application">,
): Promise<Kept> {
  const next = shownAgent(agentOf(choice));
  const reached: Kept[] = [];
  await editSettings(
    keepingFollowers(workspace, (settings) => {
      const reach = reachOf(settings, next, change);
      reached.push(reach);
      return reach === "usual" ? startingWith(settings, choice) : settings;
    }),
  );
  return reached.at(-1) ?? "gone";
}
