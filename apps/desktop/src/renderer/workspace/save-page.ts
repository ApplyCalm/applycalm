// Whether the browser toolbar's Save this job button can save the page currently shown.
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { TabState } from "../../shared/browser.ts";

const WEB_SCHEME = /^https?:\/\//i;

/** True only when the shown tab holds a loaded http or https page with no load error. */
export function canSavePage(state: TabState | undefined): boolean {
  if (state === undefined || state.failed !== undefined) return false;
  const raw = state.address.trim();
  return WEB_SCHEME.test(raw) && addressToOpen(raw) !== undefined;
}
