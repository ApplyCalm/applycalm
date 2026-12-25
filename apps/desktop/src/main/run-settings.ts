import type { StepMode } from "@applycalm/core/step-mode";
import { choicesOf } from "../shared/choices.ts";
import type { Settings } from "../shared/settings.ts";
import { runAccount } from "./codex-accounts.ts";
import type { CodexChoice } from "./import-harness.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { findTool } from "./provider-find.ts";

/**
 * The Codex the runs use: the one Settings finds, so Settings never says ready for another one, with
 * the account and traits saved there.
 */
export function codexChosen(
  data: string,
  current: Settings,
  roots: Parameters<typeof findTool>[1],
): CodexChoice {
  const found = findTool(PROVIDERS.codex, roots, current.codexPath ?? null);
  return {
    program: found?.path ?? null,
    home: runAccount(data, current).home,
    model: current.codexModel,
    effort: current.codexEffort,
    serviceTier: current.codexServiceTier,
  };
}

/** What the person chose for every run that has no choice of its own. */
export interface RunChoices {
  /** Whether a step waits for a yes where the person picked nothing for the application (§4.4). */
  readonly stepMode?: () => StepMode;
  /** Whether pictures of the tab are kept while the agent works in it (T3_FEATURES §7). */
  readonly recordsTab?: () => boolean;
}

/** What a run reads in the settings, each time as they are then. */
export const runSettings = (settings: () => Settings) => ({
  recordsTab: () => choicesOf(settings()).recordTab,
  stepMode: () => choicesOf(settings()).stepMode,
  looksAtOthers: () => choicesOf(settings()).looksAtOthers,
  ownSetup: () => settings().ownSetup === true,
  appLanguage: () => settings().language,
});
