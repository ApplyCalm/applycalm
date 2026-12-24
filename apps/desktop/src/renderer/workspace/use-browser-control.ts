import { useEffect, useState } from "react";
import type { BrowserActivity } from "../../shared/job.ts";
import { latestReads } from "../latest.ts";
import { controlOnShow } from "./browser-control.ts";

type Fill = Extract<BrowserActivity, object>;

const FIRST_RETRY_MS = 250;
const MAX_RETRY_MS = 4_000;

// The last fill known, which its own application's pane still offers to take during an outage.
let lastFill: Fill | undefined;
// The last application that changed. A fresh page has heard of none, and waits for a read.
let lastChanged: string | undefined;
type ActivityRead = BrowserActivity | { readonly error: unknown; readonly fill: Fill | undefined };

// A CV approval or answer can start a different turn during the outage. Only the open application's
// is asked for, as its pane offers no other.
async function currentFill(application: string | undefined): Promise<Fill | undefined> {
  if (application === undefined) return undefined;
  if (application !== lastFill?.application && application !== lastChanged) return undefined;
  const job = await window.applycalm.getJobActivity(application);
  return job.drives && !job.personsTab && job.turnId !== undefined
    ? { application, turnId: job.turnId }
    : undefined;
}

async function readActivity(application: string | undefined): Promise<ActivityRead> {
  try {
    return await window.applycalm.getBrowserActivity();
  } catch (error) {
    const fill = lastFill;
    try {
      return { error, fill: await currentFill(application) };
    } catch (cause) {
      // Main checks the turn id again before a press can stop anything.
      return { error: new AggregateError([error, cause]), fill };
    }
  }
}

/** Who drives the page of the open `application`, none in a new one, `placed` once it has a page. */
export function useBrowserControl(
  application: string | undefined,
  handBack: string | undefined,
  placed: boolean,
) {
  const [activity, setActivity] = useState<BrowserActivity>();
  const [failure, setFailure] = useState<"first" | "repeated">();
  useEffect(() => {
    let timer: number | undefined;
    let delay = 0;
    const reads = latestReads<ActivityRead>((result) => {
      if (typeof result === "object" && "error" in result) {
        if (result.fill !== undefined || lastFill?.application === application)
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
    function refresh(job?: string) {
      if (job !== undefined) lastChanged = job;
      void reads.read(() => readActivity(application));
    }
    const stop = window.applycalm.onJobChanged(refresh);
    refresh();
    return () => {
      window.clearTimeout(timer);
      reads.stop();
      stop();
    };
  }, [application]);
  const pane = { application, placed, failed: failure !== undefined, handBack };
  return { ...controlOnShow(activity, pane), outage: failure === "repeated" };
}
