// A tab whose page crashed: what the pane hears of it, and how it opens again. Neither the crash nor
// the reload after it sends a form (ARCHITECTURE §4.5).
import type { WebContents } from "electron";
import { letGoEnds } from "./agent-press.ts";
import { pageName } from "./first-page.ts";
import { personHandsBack } from "./presses.ts";

// What each tab was last sent to. A crash just before a tab's first page shows leaves no other word
// of its address.
const sentTo = new WeakMap<WebContents, string>();

/** Runs `changed`, then `crashed` with the tab's id, each time `page`'s process ends in a crash. */
export function followCrash(
  page: WebContents,
  changed: () => void,
  crashed?: (tabId: number) => void,
): void {
  page.on("did-start-navigation", ({ url, isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument && url !== "about:blank") sentTo.set(page, url);
  });
  page.on("render-process-gone", () => {
    // A press or a Send it before the crash was for the page that is gone, so what opens next sends
    // no form on it.
    personHandsBack(page);
    letGoEnds(page);
    if (!page.isCrashed()) return;
    changed();
    crashed?.(page.id);
  });
}

/**
 * The address a reload of `page` opens when it crashed. Chromium's own reload would send the form
 * again that a page came from. Nothing for a page that runs, which Chromium reloads, and nothing for
 * a tab that was sent nowhere yet.
 */
export const crashedAddress = (page: WebContents): URL | undefined =>
  page.isCrashed()
    ? (URL.parse(pageName(page).address || (sentTo.get(page) ?? "")) ?? undefined)
    : undefined;

/** The mark of a page that crashed, which the state leaves out once the tab loads again. */
export const crashMark = (page: WebContents, loading: boolean): { readonly crashed?: true } =>
  crashedAddress(page) !== undefined && !loading ? { crashed: true } : {};
