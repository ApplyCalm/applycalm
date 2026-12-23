import { useEffect, useRef } from "react";
import type { SettingsState } from "../use-settings.ts";
import { isSetup } from "./steps.ts";

/**
 * Ends the first set-up once the person goes from it to another page, by its own buttons or by the
 * sidebar, so the app no longer opens on it. Settings over it leaves it where it is.
 */
export function useSetupLeft(page: string, { settings, choose }: SettingsState): void {
  const last = useRef(page);
  const { setup } = settings;
  useEffect(() => {
    const left = isSetup(last.current) && !isSetup(page);
    last.current = page;
    if (left && setup !== undefined) choose({ setup: "done" });
  }, [page, setup, choose]);
}
