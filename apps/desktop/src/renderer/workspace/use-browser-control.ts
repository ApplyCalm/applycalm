import { useEffect, useState } from "react";
import type { BrowserActivity } from "../../shared/job.ts";
import { latestReads } from "../latest.ts";

export type Control = { readonly take: () => void } | { readonly handBack: () => void };

async function readActivity() {
  try {
    return await window.applycalm.getBrowserActivity();
  } catch (error) {
    window.reportError(error);
    return undefined;
  }
}

/** The browser follows the active turn, even while a different job's feed is open. */
export function useBrowserControl(handBack: string | undefined) {
  const [activity, setActivity] = useState<BrowserActivity>();
  useEffect(() => {
    const reads = latestReads(setActivity);
    const refresh = () => void reads.read(readActivity);
    const stop = window.applycalm.onJobChanged(refresh);
    refresh();
    return () => {
      reads.stop();
      stop();
    };
  }, []);
  const filling = typeof activity === "object";
  const reads = activity === "reading";
  const agent = activity === undefined ? null : filling || reads;
  let control: Control | undefined;
  if (filling) {
    const { application, turnId } = activity;
    control = { take: () => void window.applycalm.takeControl(application, turnId) };
  } else if ((activity === "idle" || reads) && handBack !== undefined) {
    control = { handBack: () => void window.applycalm.handBack(handBack) };
  }
  return { agent, reads, busy: activity !== "idle", control };
}
