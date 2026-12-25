import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { leadsOn } from "./application/waits.ts";
import type { Need } from "./need-lines.ts";

/** What waits for the person beside `application`: the first the phone can answer, or else one that
 * only the computer can. */
export function nextNeed(waiting: readonly Need[] | undefined, application: string) {
  const others = (waiting ?? []).filter((need) => need.application !== application);
  return others.find(({ onComputer }) => onComputer !== true) ?? others[0];
}

/** What waits for the person after `job`, once nothing of it does. */
export const needAfter = (waiting: readonly Need[] | undefined, job: PhoneJob | undefined) =>
  job !== undefined && leadsOn(job) ? nextNeed(waiting, job.application) : undefined;
