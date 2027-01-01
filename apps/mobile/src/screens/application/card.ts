import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { OpenJob } from "@applycalm/core/phone-side/open-job";

/** What every card of an application needs beside its own part. */
export interface CardOf {
  readonly job: PhoneJob;
  readonly open: OpenJob;
  /** Nothing can be pressed: what is shown is old, or another press is under way. */
  readonly off: boolean;
  /** A press is under way, so what it sent can no longer be changed. */
  readonly sending: boolean;
}
