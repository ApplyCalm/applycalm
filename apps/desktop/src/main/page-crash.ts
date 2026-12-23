// What a crash of a tab's page does to the run whose agent works on it (ARCHITECTURE §9).
import { endedByTools, type Runs } from "./job-tools.ts";
import { agentHas } from "./tab-driver.ts";

/**
 * The page of tab `tabId` crashed, so the turn whose agent works on it ends. The agent works on the
 * first tab alone, and a turn whose tab is the person's goes on.
 */
export function pageCrashed(runs: Runs, tabId: number): void {
  if (tabId !== runs.options.tab().id || !agentHas(tabId)) return;
  const application = runs.readers.userOf(tabId);
  const over = application === undefined ? undefined : runs.latestRun.get(application)?.over;
  if (application !== undefined && over !== undefined)
    endedByTools(runs, application, over, "tabCrashed");
}
