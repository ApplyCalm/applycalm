import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { appliedNow } from "@applycalm/core/phone-side/waits";

/**
 * What the screen says where the application has no page: that it was sent, that its page closed or
 * that it had none. The computer closes the page once the form arrived.
 */
export function noPageOf(job: PhoneJob | undefined, gone: boolean): "applied" | "gone" | "none" {
  if (job !== undefined && appliedNow(job)) return "applied";
  return gone ? "gone" : "none";
}
