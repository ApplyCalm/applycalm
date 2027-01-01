// Whether the browser toolbar's Save this job button can save the page currently shown.
import type { TabState } from "../../shared/browser.ts";
import { pageToSave } from "../../shared/sent-job.ts";

/** True only when the shown tab holds a finished http or https page while no turn is working. */
export const canSavePage = (state: TabState | undefined, busy = false): boolean =>
  !busy && state !== undefined && pageToSave(state) !== undefined;
