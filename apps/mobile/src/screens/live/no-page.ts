import type { PhoneJob } from "@applycalm/core/phone-link/job";

/**
 * What the screen says where the application has no page: that it was sent, that its page closed or
 * that it had none. The computer closes the page once the form arrived.
 */
export function noPageOf(
  job: Pick<PhoneJob, "applied"> | undefined,
  gone: boolean,
): "applied" | "gone" | "none" {
  if (job?.applied === true) return "applied";
  return gone ? "gone" : "none";
}
