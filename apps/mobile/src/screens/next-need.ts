import type { Need } from "./need-lines.ts";

/** What waits for the person beside `application`: the first the phone can answer, or else one that
 * only the computer can. */
export function nextNeed(waiting: readonly Need[] | undefined, application: string) {
  const others = (waiting ?? []).filter((need) => need.application !== application);
  return others.find(({ onComputer }) => onComputer !== true) ?? others[0];
}
