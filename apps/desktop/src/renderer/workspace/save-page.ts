// Whether the browser toolbar's Save this job button can save the page currently shown.
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { TabState } from "../../shared/browser.ts";

const WEB_SCHEME = /^https?:\/\//i;

/** True only when the shown tab holds a finished http or https page while no turn is working. */
export function canSavePage(state: TabState | undefined, busy = false): boolean {
  if (busy || state === undefined || state.loading || state.failed !== undefined) return false;
  const raw = state.address.trim();
  return WEB_SCHEME.test(raw) && addressToOpen(raw) !== undefined;
}
