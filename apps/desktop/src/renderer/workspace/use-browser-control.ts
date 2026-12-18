import { useEffect, useState } from "react";
import type { BrowserActivity } from "../../shared/job.ts";
import { latestReads } from "../latest.ts";

export type Control = Extract<BrowserActivity, object> | { readonly handBack: string };

const FIRST_RETRY_MS = 250;
const MAX_RETRY_MS = 4_000;

type ActivityRead = BrowserActivity | { readonly error: unknown };

async function readActivity(): Promise<ActivityRead> {
  try {
    return await window.applycalm.getBrowserActivity();
  } catch (error) {
    return { error };
  }
}

/** The browser follows the active turn, even while a different job's feed is open. */
export function useBrowserControl(handBack: string | undefined) {
  const [activity, setActivity] = useState<BrowserActivity>();
  useEffect(() => {
    let timer: number | undefined;
    let delay = FIRST_RETRY_MS;
    const reads = latestReads<ActivityRead>((result) => {
      if (typeof result === "object" && "error" in result) {
        // A quiet fill may never send another job change. Report the outage once.
        if (delay === FIRST_RETRY_MS) window.reportError(result.error);
        setActivity(undefined);
        timer = window.setTimeout(refresh, delay);
        delay = Math.min(delay * 2, MAX_RETRY_MS);
        return;
      }
      delay = FIRST_RETRY_MS;
      setActivity(result);
    });
    function refresh() {
      window.clearTimeout(timer);
      void reads.read(readActivity);
    }
    const stop = window.applycalm.onJobChanged(refresh);
    refresh();
    return () => {
      window.clearTimeout(timer);
      reads.stop();
      stop();
    };
  }, []);
  const filling = typeof activity === "object";
  const reads = activity === "reading";
  const agent = activity === undefined ? null : filling || reads;
  let control: Control | undefined;
  if (filling) control = activity;
  else if (activity !== undefined && handBack !== undefined) control = { handBack };
  return { agent, reads, busy: activity !== "idle", control };
}
