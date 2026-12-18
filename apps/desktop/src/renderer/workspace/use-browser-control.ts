import { useEffect, useState } from "react";
import type { BrowserActivity } from "../../shared/job.ts";
import { latestReads } from "../latest.ts";

type Fill = Extract<BrowserActivity, object>;
export type Control = Fill | { readonly handBack: string };

const FIRST_RETRY_MS = 250;
const MAX_RETRY_MS = 4_000;

// The first tab belongs to the window. Opening a different job replaces only its toolbar.
let lastFill: Fill | undefined;
type ActivityRead = BrowserActivity | { readonly error: unknown; readonly fill: Fill | undefined };

// A CV approval or answer can start a different turn during the outage.
async function currentFill(previous: Fill | undefined, changed: string | undefined) {
  for (const application of new Set([previous?.application, changed])) {
    if (application === undefined) continue;
    const job = await window.applycalm.getJobActivity(application);
    if (job.drives && !job.personsTab && job.turnId !== undefined)
      return { application, turnId: job.turnId };
  }
  return undefined;
}

async function readActivity(changed: string | undefined): Promise<ActivityRead> {
  try {
    return await window.applycalm.getBrowserActivity();
  } catch (error) {
    const fill = lastFill;
    try {
      return { error, fill: await currentFill(fill, changed) };
    } catch (cause) {
      // Main checks the turn id again before a press can stop anything.
      return { error: new AggregateError([error, cause]), fill };
    }
  }
}

/** The browser follows the active turn, even while a different job's feed is open. */
export function useBrowserControl(handBack: string | undefined) {
  const [activity, setActivity] = useState<BrowserActivity>();
  const [failure, setFailure] = useState<"first" | "repeated">();
  useEffect(() => {
    let timer: number | undefined;
    let changed: string | undefined;
    let delay = 0;
    const reads = latestReads<ActivityRead>((result) => {
      if (typeof result === "object" && "error" in result) {
        lastFill = result.fill;
        setActivity(result.fill);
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
      lastFill = typeof result === "object" ? result : undefined;
      setActivity(result);
    });
    function refresh(application?: string) {
      if (application !== undefined) changed = application;
      void reads.read(() => readActivity(changed));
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
