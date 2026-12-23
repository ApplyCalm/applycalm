// What the browser asks of the rest of the app.
import type { i18n } from "i18next";
import type { JobRuns } from "./job-run.ts";
import type { settingsKeeper } from "./settings-store.ts";

/**
 * What the browser asks of the settings, the messages and the runs, which are served after it:
 * until then no turn drives the tab.
 */
export const askedByBrowser = (
  settings: ReturnType<typeof settingsKeeper>,
  text: i18n,
  runs: () => JobRuns | undefined,
  takeFailed: (error: unknown) => void,
) => ({
  noMoreBoxes: () => text.t("browser.noMoreBoxes"),
  look: () => settings.current().browserLook ?? "system",
  personDrives: () => runs()?.personDrives() ?? true,
  onCrash: (tabId: number) => runs()?.pageCrashed(tabId),
  personMoves: async (move?: "reload") => runs()?.takeControl(move).catch(takeFailed),
});
