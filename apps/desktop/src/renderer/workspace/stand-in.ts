// The fallback agent that starts a new application, while the account of the agent it would start
// with is at its usage limit (main/stand-in.ts). T3 Code's new threads take their fallback model so.
import { createContext, useEffect, useState } from "react";
import type { NamedAgent } from "../../shared/job.ts";
import { sameLimit, type StandIn } from "../../shared/limits.ts";
import type { Settings } from "../../shared/settings.ts";
import { latestReads } from "../latest.ts";
import { useNowUntil } from "../use-now-until.ts";

/** The fallback agent the page names, for the button in the browser's bar that starts a job too. */
export const StandInContext = createContext<NamedAgent | undefined>(undefined);

/** One search's stand-in, so none shows in another search while that one's is read. */
interface Read {
  readonly search: string | null;
  readonly standIn: StandIn | null;
}

async function readStandIn(search: string | null, { fallback }: Settings): Promise<Read> {
  if (fallback === undefined) return { search, standIn: null };
  try {
    return { search, standIn: await window.applycalm.standIn(search) };
  } catch (error) {
    // The page then names the agent that does start the application.
    console.error(error);
    return { search, standIn: null };
  }
}

/**
 * Who starts a new application in `search` in place of its agent. It is read as the page opens and
 * as `settings` or a sign-in change, and not as other applications work, so the agent a person is
 * writing to does not change by itself.
 */
export function useStandIn(search: string | null, settings: Settings, live: boolean) {
  const [read, setRead] = useState<Read>();
  // The person chose the agent at its limit, for as long as the page stays open.
  const [anyway, setAnyway] = useState<NamedAgent>();
  useEffect(() => {
    if (!live) return undefined;
    const reads = latestReads(setRead);
    const load = () => void reads.read(() => readStandIn(search, settings));
    load();
    const stop = window.applycalm.onLimitsChanged(load);
    return () => {
      reads.stop();
      stop();
    };
  }, [live, search, settings]);
  const found = read?.search === search ? read.standIn : null;
  const resetsAt = found === null ? undefined : new Date(found.resetsAt);
  const now = useNowUntil(resetsAt);
  const over = resetsAt === undefined || resetsAt <= now;
  const refused = found !== null && anyway !== undefined && sameLimit(anyway, found.agent);
  return {
    now,
    standIn: found === null || over || refused ? undefined : found,
    refuse: () => setAnyway(found?.agent),
  };
}
