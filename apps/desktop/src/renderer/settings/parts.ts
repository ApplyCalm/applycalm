import { useState } from "react";
import type { SettingsState } from "../use-settings.ts";
import type { Section } from "./sections.ts";

/** A section of Settings, or a part of one or the first set-up, that says that a save failed. */
export type Part = Section | "background" | "goal" | "traces" | "setup";

/**
 * The settings for each part of Settings. Only the part whose save failed last says that a choice was
 * not saved. A page outside Settings saves as General, which has the same choices.
 */
export function useParts(state: SettingsState): (part: Part) => SettingsState {
  const [last, setLast] = useState<Part>("general");
  return (part) => ({
    settings: state.settings,
    saveFailed: state.saveFailed && last === part,
    choose: (change, onFailed) =>
      state.choose(change, () => {
        setLast(part);
        onFailed?.();
      }),
    saveWith: async (save) => {
      const kept = await state.saveWith(save);
      if (!kept) setLast(part);
      return kept;
    },
  });
}
