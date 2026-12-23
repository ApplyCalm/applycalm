// A tab whose page crashed: what the pane hears of it, and how it opens again. Neither the crash nor
// the reload after it sends a form (ARCHITECTURE §4.5).
import type { WebContents } from "electron";
import { personHandsBack } from "./presses.ts";

/** Runs `changed`, then `crashed` with the tab's id, each time `page`'s process ends in a crash. */
export function followCrash(
  page: WebContents,
  changed: () => void,
  crashed?: (tabId: number) => void,
): void {
  page.on("render-process-gone", () => {
    // A press before the crash was for the page that is gone, so what opens next sends no form on it.
    personHandsBack(page);
    if (!page.isCrashed()) return;
    changed();
    crashed?.(page.id);
  });
}

/** The mark of a page that crashed, which the state leaves out once the tab loads again. */
export const crashMark = (page: WebContents, loading: boolean): { readonly crashed?: true } =>
  page.isCrashed() && !loading ? { crashed: true } : {};

/**
 * The address a reload of `page` opens when it crashed. Chromium's own reload would send the form
 * again that a page came from. Nothing for a page that runs, which Chromium reloads.
 */
export const crashedAddress = (page: WebContents): URL | undefined =>
  page.isCrashed() ? (URL.parse(page.getURL()) ?? undefined) : undefined;
