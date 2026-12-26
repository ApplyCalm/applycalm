import { useState } from "react";
import type { SettingsState } from "../use-settings.ts";

/**
 * The settings for each part of one Settings page, by a name of its own. Only the part that saved
 * last says that a choice was not saved, `first` while none has.
 */
export function useParts(state: SettingsState, first: string): (part: string) => SettingsState {
  const [last, setLast] = useState(first);
  return (part) => ({
    settings: state.settings,
    saveFailed: state.saveFailed && last === part,
    choose: (change) => {
      setLast(part);
      state.choose(change);
    },
    saveWith: (save) => {
      setLast(part);
      return state.saveWith(save);
    },
  });
}
