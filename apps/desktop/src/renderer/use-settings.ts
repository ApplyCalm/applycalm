import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Settings, SettingsChange } from "../shared/settings.ts";
import { showChoices } from "./choices.ts";
import { showLanguage } from "./i18n.ts";

type Save = (latest: Settings) => Promise<Settings | undefined>;

export interface SettingsState {
  readonly settings: Settings;
  readonly saveFailed: boolean;
  /** Saves a choice, and calls `onFailed` when it was not kept. */
  readonly choose: (change: SettingsChange, onFailed?: () => void) => void;
  /**
   * Shows the settings `save` answers with, as an account action saves them in the main process,
   * or nothing new when it answers with none. `save` gets the settings every save before it left,
   * which the page may not show yet. Answers whether the save was kept.
   */
  readonly saveWith: (save: Save) => Promise<boolean>;
}

/** Shows the settings as they are, once a press named another agent than they do by now. */
export const showsAnew = ({ saveWith }: Pick<SettingsState, "saveWith">): Promise<boolean> =>
  saveWith(async () => (await window.applycalm.getSettings()).settings);

/** The person's settings, and a way to change them that the main process saves. */
export function useSettings(initial: Settings): SettingsState {
  const { i18n } = useTranslation();
  const [settings, setSettings] = useState(initial);
  const [saveFailed, setSaveFailed] = useState(false);
  const pending = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(initial);

  async function show(save: Save): Promise<void> {
    const saved = await save(latest.current);
    if (saved === undefined) return;
    latest.current = saved;
    if (saved.language !== i18n.language) {
      await i18n.changeLanguage(saved.language);
      showLanguage(i18n, saved.language);
    }
    showChoices(saved);
    setSettings(saved);
    setSaveFailed(false);
  }

  // One change at a time, so the page shows each answer in the order the choices were made.
  function saveWith(save: Save): Promise<boolean> {
    const kept = pending.current
      .then(async () => {
        await show(save);
        return true;
      })
      .catch((error: unknown) => {
        // The person sees that the choice was not kept. The cause goes to the developer console.
        console.error(error);
        setSaveFailed(true);
        return false;
      });
    pending.current = kept;
    return kept;
  }

  const choose = (change: SettingsChange, onFailed?: () => void): void =>
    void saveWith(() => window.applycalm.changeSettings(change)).then((kept) =>
      kept ? undefined : onFailed?.(),
    );

  return { settings, saveFailed, choose, saveWith };
}
