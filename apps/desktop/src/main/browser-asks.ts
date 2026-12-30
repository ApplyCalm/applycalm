// What the browser asks of the rest of the app.
import { type ProfilesStart, startProfiles } from "./browser-profiles-ipc.ts";
import type { FormPageOptions } from "./form-page-ipc.ts";
import type { PageClosing } from "./job-page-close.ts";
import type { JobRuns } from "./job-run.ts";
import type { OneAtATime } from "./one-at-a-time.ts";
import type { PersonReads } from "./page-point.ts";
import type { Moved } from "./tab-driver.ts";

/**
 * What the browser asks of the settings, the messages and the runs, which are served after it:
 * until then no turn drives the tab.
 */
export const askedByBrowser = async (
  asking: ProfilesStart & Pick<FormPageOptions, "changed">,
  runs: () => JobRuns | undefined,
  { takeFailed }: { readonly takeFailed: (error: unknown) => void },
) => ({
  changed: asking.changed,
  profiles: await startProfiles(asking, runs),
  noMoreBoxes: () => asking.text.t("browser.noMoreBoxes"),
  look: () => asking.settings.current().browserLook ?? "system",
  personDrives: (tabId: number) => runs()?.personDrives(tabId) ?? true,
  needs: {
    holds: (application: number) => runs()?.holdsPage(application) ?? false,
    works: (application: number) => runs()?.worksOn(application) ?? false,
    holdsForm: (application: number, tabId: number) =>
      runs()?.holdsForm(application, tabId) ?? false,
  },
  goesOn: (application: number) => {
    const { working = false, drives = false } = runs()?.activity(application) ?? {};
    return working || drives || runs()?.goingOn(application) === true;
  },
  // Before the runs are served no turn starts.
  betweenTurns: ((step) => runs()?.betweenTurns(step) ?? step()) satisfies OneAtATime["inTurn"],
  undoes: (application: number) => runs()?.archivedFrom.has(application) ?? false,
  personUses: (application: number) => runs()?.used(application),
  keepsPage: ((tab, page) =>
    runs()?.keepsPage(tab, page) ?? null) satisfies PageClosing["keepsPage"],
  // The runs are served before the page can call.
  closesPage: (async (close, page) =>
    (await runs()?.closesPage(close, page)) ?? "moved") satisfies PageClosing["closesPage"],
  pageLetGo: (application: number) => runs()?.pageLetGo(application),
  pageClosed: (left?: number) => {
    if (left !== undefined) runs()?.pageLetGo(left);
    void runs()?.line?.next().catch(takeFailed);
  },
  onSwitch: (application: number) => runs()?.tabsSwitched(application),
  onCrash: (tabId: number) => runs()?.pageCrashed(tabId),
  personReads: ((application, page) =>
    runs()?.personReads(application, page) ?? Promise.resolve(undefined)) satisfies PersonReads,
  personMoves: async (move: Moved) => runs()?.takeControl(move).catch(takeFailed),
});
