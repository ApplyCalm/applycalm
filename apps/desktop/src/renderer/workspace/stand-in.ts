// The fallback agent that starts a new application, while the account of the agent it would start
// with is at its usage limit (main/stand-in.ts). T3 Code's new threads take their fallback model so.
import { createContext, useEffect, useRef, useState } from "react";
import type { Agent, NamedAgent } from "../../shared/job.ts";
import { sameLimit, type StandIn } from "../../shared/limits.ts";
import type { Settings } from "../../shared/settings.ts";
import type { ToNamed } from "../../shared/shown-agent.ts";
import { latestReads } from "../latest.ts";
import { useNowUntil } from "../use-now-until.ts";

/**
 * The agent the page names itself, the fallback one or one picked there, for the button in the
 * browser's bar that starts a job too, or that the page can't tell yet who starts one.
 */
export const StandInContext = createContext<ToNamed | "reading" | undefined>(undefined);

/** One search's stand-in, so none shows in another search while that one's is read. */
interface Read {
  readonly search: string | null;
  readonly picked: Agent | undefined;
  readonly standIn: StandIn | null;
  /** The settings it was read for. Settings can change over the page, which stays open under it. */
  readonly settings: Settings;
  /** A sign-in or a job search changed since, and the next answer is on its way. */
  readonly old?: true;
}

/** The fallback agent refused in one job search, whose others still name it. */
interface Refusal {
  readonly search: string | null;
  /** The agent at its limit that the person chose there. */
  readonly agent: NamedAgent;
}

async function readStandIn(
  search: string | null,
  settings: Settings,
  picked: Agent | undefined,
): Promise<Read> {
  const none = { search, settings, picked, standIn: null };
  if (settings.fallback === undefined) return none;
  try {
    return {
      ...none,
      standIn: await window.applycalm.standIn({ search, ...(picked ? { picked } : {}) }),
    };
  } catch (error) {
    // The page then names the agent that does start the application.
    console.error(error);
    return none;
  }
}

/**
 * Who starts a new application in `search` in place of its agent. It is read as the page opens and
 * as `settings`, a job search or a sign-in change, and not as other applications work, so the agent
 * a person is writing to does not change by itself. `picked` is the agent picked there, if any.
 */
export function useStandIn(
  search: string | null,
  settings: Settings,
  { live, picked }: { readonly live: boolean; readonly picked: Agent | undefined },
) {
  const readAgain = useRef<() => void>(undefined);
  const [read, setRead] = useState<Read>();
  // Where the person chose the agent at its limit, for as long as the page stays open.
  const [anyway, setAnyway] = useState<readonly Refusal[]>([]);
  useEffect(() => {
    if (!live) return undefined;
    const reads = latestReads(setRead);
    const load = () => void reads.read(() => readStandIn(search, settings, picked));
    const again = () => {
      setRead((last) => last && { ...last, old: true });
      load();
    };
    readAgain.current = again;
    load();
    const stops = [
      window.applycalm.onLimitsChanged(again),
      window.applycalm.onSearchesChanged(again),
    ];
    return () => {
      reads.stop();
      for (const stop of stops) stop();
    };
  }, [live, search, settings, picked]);
  const found = read?.search === search && read.picked === picked ? read.standIn : null;
  const answered =
    read?.search === search && read.settings === settings && read.picked === picked && !read.old;
  const resetsAt = found === null ? undefined : new Date(found.resetsAt);
  const now = useNowUntil(resetsAt);
  const over = resetsAt === undefined || resetsAt <= now;
  const refused =
    found !== null &&
    anyway.some((one) => one.search === search && sameLimit(one.agent, found.agent));
  const standIn = found === null || over || refused ? undefined : found;
  return {
    now,
    standIn,
    /** Reads it once more, as after a Send that met another agent than the page named. */
    again: () => readAgain.current?.(),
    // What is sent before the answer would go to an agent that may be at its limit.
    reading: live && settings.fallback !== undefined && !answered,
    refuse: () => {
      if (found) setAnyway((all) => [...all, { search, agent: found.agent }]);
    },
  };
}
