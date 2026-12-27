// The agent of new applications and CV imports is the one last picked in a message box, as T3
// Code's sticky model (composerDraftStore.ts, setStickyModelSelection).
import { isDeepStrictEqual } from "node:util";
import { type AgentChoice, keepForFollowers } from "@applycalm/core/agent-choices";
import { defaultAgent, sameModel } from "../shared/fallback.ts";
import type { Agent, AgentPick } from "../shared/job.ts";
import { levelKey, rememberedTraits } from "../shared/model-levels.ts";
import { parseSettings, type Settings } from "../shared/settings.ts";
import { settingsSetup, setupNamed } from "../shared/setups.ts";
import { chooseAccount } from "./codex-accounts.ts";
import { choiceOf, type RunAgent, shownAgent } from "./run-agent.ts";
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
    // The agent menu lists Pi and OpenCode while one is the default, and goes on to.
    ...(settings.piModel === undefined ? {} : { piInPicker: true }),
    ...(settings.openCode === undefined ? {} : { directInPicker: true }),
  };
}

/** Whether a pick of `change` made `next` the agent of new applications too, on what is saved now. */
function startsNew(settings: Settings, next: Agent, change: Omit<AgentPick, "application">) {
  // Nothing new starts on an account the person removed. Its own application asks what to do.
  if (next.account !== null && setupNamed(settings, next.account) === undefined) return false;
  const part = change.effort !== undefined || change.serviceTier !== undefined;
  return !part || sameModel(defaultAgent(settings), next);
}

/**
 * Starts new applications and CV imports with `choice`, which the person made by picking `change`.
 * As in T3 Code, a level or a speed is of the model it was pressed for, so new applications take it
 * only when they start with that model. Each application at work keeps the agent it has.
 */
export async function startNewWith(
  { workspace, agentOf, editSettings }: DefaultServices,
  choice: AgentChoice,
  change: Omit<AgentPick, "application">,
): Promise<void> {
  const next = shownAgent(agentOf(choice));
  // The followers keep what they follow now, whatever the settings come to in their own turn.
  await workspace(keepForFollowers(choiceOf(agentOf(undefined))));
  await editSettings((settings) =>
    startsNew(settings, next, change) ? startingWith(settings, choice) : settings,
  );
}
