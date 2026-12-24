// How a screen follows the connection and the person's choices.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { LinkView } from "./link/phone-link.ts";
import { link, settings } from "./phone.ts";
import type { SettingsView } from "./settings/app-settings.ts";

export const useLink = (): LinkView => useSyncExternalStore(link.listen, link.view);
export const useSettings = (): SettingsView => useSyncExternalStore(settings.listen, settings.view);

/** Whether `now` has held for `ms`, so something that is over at once is never shown. */
export function useHeld(now: boolean, ms: number): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!now) return undefined;
    const timer = setTimeout(() => setHeld(true), ms);
    return () => {
      clearTimeout(timer);
      setHeld(false);
    };
  }, [now, ms]);
  return now && held;
}
