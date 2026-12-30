// What a crash of a tab's page does to the run whose agent works on it (ARCHITECTURE §9).
import { crashStops } from "@applycalm/browser-engine/page-owners";
import type { Runs } from "./job-tools.ts";
import { agentHas } from "./tab-driver.ts";
import { endedByTools } from "./tools-end.ts";

/**
 * The page of tab `tabId` crashed, so the turn whose agent works on it ends, and no other one. An
 * agent works on a first tab alone. A turn goes on when the tab is the person's, or still shows
 * another application's page with none of its own cut off on its way.
 */
export function pageCrashed(runs: Runs, tabId: number): void {
  const reading = runs.readers.readingOn(tabId);
  if (reading === undefined || !agentHas(tabId)) return;
  const { application, page } = reading;
  if (!crashStops(page, application)) return;
  const over = runs.latestRun.get(application)?.over;
  if (over !== undefined) endedByTools(runs, application, over, "tabCrashed");
}
