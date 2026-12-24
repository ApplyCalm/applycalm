import { choicesOf } from "../shared/choices.ts";
import type { Settings } from "../shared/settings.ts";

/** What a run reads in the settings, each time as they are then. */
export const runSettings = (settings: () => Settings) => ({
  stepMode: () => choicesOf(settings()).stepMode,
  looksAtOthers: () => choicesOf(settings()).looksAtOthers,
  ownSetup: () => settings().ownSetup === true,
  appLanguage: () => settings().language,
});
