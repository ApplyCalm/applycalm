import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Settings, SettingsChange } from "../shared/settings.ts";
import { showLanguage } from "./i18n.ts";

export interface SettingsState {
  readonly settings: Settings;
  readonly saveFailed: boolean;
  readonly choose: (change: SettingsChange) => void;
}

/** The person's settings, and a way to change them that the main process saves. */
export function useSettings(initial: Settings): SettingsState {
  const { i18n } = useTranslation();
  const [settings, setSettings] = useState(initial);
  const [saveFailed, setSaveFailed] = useState(false);
  const pending = useRef<Promise<void>>(Promise.resolve());

  async function save(change: SettingsChange): Promise<void> {
    const saved = await window.applycalm.changeSettings(change);
    if (saved.language !== i18n.language) {
      await i18n.changeLanguage(saved.language);
      showLanguage(i18n, saved.language);
    }
    setSettings(saved);
    setSaveFailed(false);
  }

  // One change at a time, so the page shows each answer in the order the choices were made.
  function choose(change: SettingsChange): void {
    pending.current = pending.current
      .then(() => save(change))
      .catch((error: unknown) => {
        // The person sees that the choice was not kept. The cause goes to the developer console.
        console.error(error);
        setSaveFailed(true);
      });
  }

  return { settings, saveFailed, choose };
}
