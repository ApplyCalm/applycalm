import type { StepMode } from "@applycalm/core/step-mode";
import { choicesOf } from "../shared/choices.ts";
import type { Settings } from "../shared/settings.ts";
import { runAccount } from "./codex-accounts.ts";
import type { CodexChoice } from "./import-harness.ts";
import type { OwnSetupChoices } from "./own-setup.ts";
import type { ToolReading } from "./own-tools.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import type { HarnessId } from "./run-agent.ts";
import { findTool, type SearchRoots } from "./provider-find.ts";

/**
 * The Codex the runs use: the one Settings finds for the account `tools` reads, so Settings never
 * says ready for another one, with the account and traits saved there.
 */
export function codexChosen(
  data: string,
  current: Settings,
  { searchRoots, tools }: { readonly searchRoots: SearchRoots; readonly tools: ToolReading },
): CodexChoice {
  const found = findTool(PROVIDERS.codex, searchRoots, tools.path("codex"));
  return {
    program: found?.path ?? null,
    env: tools.codexEnv(),
    args: tools.typed("codex").args,
    customModels: tools.customModels("codex"),
    home: runAccount(data, current).home,
    model: current.codexModel,
    effort: current.codexEffort,
    serviceTier: current.codexServiceTier,
  };
}

/** What the person chose for every run that has no choice of its own. */
export interface RunChoices extends OwnSetupChoices {
  /** Whether a step waits for a yes where the person picked nothing for the application (§4.4). */
  readonly stepMode?: () => StepMode;
  /** Which time pictures of the tab are kept as the agent works in it, or nothing while none are. */
  readonly recordsTab?: () => number | undefined;
}

/** Whether the person chose to run `tool` with their own setup, which each has a yes of its own for. */
const runsOwnSetup = ({ ownSetup, ownSetupTools = [] }: Settings, tool: HarnessId) =>
  tool === "codex" ? ownSetup === true : ownSetupTools.some((one) => one === tool);

/** Whether any tool runs with the person's own setup. */
export const anyOwnSetup = ({ ownSetup, ownSetupTools = [] }: Settings) =>
  ownSetup === true || ownSetupTools.length > 0;

/** What a run reads in the settings, each time as they are then. */
export const runSettings = (settings: () => Settings) => ({
  stepMode: () => choicesOf(settings()).stepMode,
  looksAtOthers: () => choicesOf(settings()).looksAtOthers,
  ownSetup: (tool: HarnessId) => runsOwnSetup(settings(), tool),
  places: () => choicesOf(settings()).agentsAtOnce,
  appLanguage: () => settings().language,
});
