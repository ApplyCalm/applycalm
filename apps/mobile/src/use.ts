// How a screen follows the connection and the person's choices.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { LinkView } from "./link/phone-link.ts";
import type { JobShown, OpenJob } from "./jobs/open-job.ts";
import { desk, link, settings } from "./phone.ts";
import type { SettingsView } from "./settings/app-settings.ts";

export const useLink = (): LinkView => useSyncExternalStore(link.listen, link.view);
export const useSettings = (): SettingsView => useSyncExternalStore(settings.listen, settings.view);

/** An application as the phone last read it, and what the person can do with it. */
export function useJob(application: string): JobShown & { readonly open: OpenJob } {
  const open = desk.job(application);
  return { ...useSyncExternalStore(open.listen, open.shown), open };
}

/** A connection that is back sooner than this is never said to be lost, as in T3 Code. */
export const QUIET_MS = 800;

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
