// The fills the browser bar knew of last, by application. During an outage each application's pane
// still offers to take its own, whichever others the agent works on beside it.
import type { BrowserActivity } from "../../shared/job.ts";

export type Fill = Extract<BrowserActivity, object>;

export function lastFills() {
  const fills = new Map<string, Fill>();
  // A fresh page has heard of none, and waits for a read.
  const changed = new Set<string>();
  return {
    of: (application: string | undefined): Fill | undefined =>
      application === undefined ? undefined : fills.get(application),
    /** The page of `application` was read, and shows `fill` or none. */
    keep: (application: string | undefined, fill: Fill | undefined): void => {
      if (application !== undefined) fills.delete(application);
      if (fill !== undefined) fills.set(fill.application, fill);
    },
    /** `application` changed, so it can have a fill by now. */
    heard: (application: string): void => void changed.add(application),
    /** Whether `application` had a fill or changed since, so it is worth asking for. */
    mayFill: (application: string): boolean => fills.has(application) || changed.has(application),
  };
}
