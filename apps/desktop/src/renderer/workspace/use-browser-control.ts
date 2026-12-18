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
  const [failure, setFailure] = useState<"first" | "repeated">();
  useEffect(() => {
    let timer: number | undefined;
    let delay = 0;
    const reads = latestReads<ActivityRead>((result) => {
      if (typeof result === "object" && "error" in result) {
        // Job changes can prompt a read, but must not postpone a scheduled retry.
        if (timer !== undefined) return;
        if (delay === 0) window.reportError(result.error);
        setFailure(delay === 0 ? "first" : "repeated");
        delay = delay === 0 ? FIRST_RETRY_MS : Math.min(delay * 2, MAX_RETRY_MS);
        timer = window.setTimeout(() => {
          timer = undefined;
          refresh();
        }, delay);
        return;
      }
      window.clearTimeout(timer);
      timer = undefined;
      delay = 0;
      setFailure(undefined);
      setActivity(result);
    });
    function refresh() {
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
  const unknown = failure !== undefined || activity === undefined;
  const agent = unknown ? null : filling || reads;
  let control: Control | undefined;
  // Take control checks the application and turn again in main. Hand back starts a new turn.
  if (filling) control = activity;
  else if (!unknown && handBack !== undefined) control = { handBack };
  return {
    agent,
    reads,
    busy: unknown || activity !== "idle",
    control,
    outage: failure === "repeated",
  };
}
