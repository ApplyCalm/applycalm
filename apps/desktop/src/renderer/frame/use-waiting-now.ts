import { useMemo } from "react";
import { useFrameData } from "./frame-data.ts";
import { type WaitingJob, waitingNow } from "./waiting-now.ts";

/** What waits for the person now, or undefined until it is read, and on a preview page. */
export function useWaitingNow(): readonly WaitingJob[] | undefined {
  const { line, now, threads, unread, workingOn } = useFrameData();
  return useMemo(() => {
    if (threads === undefined) return undefined;
    // A job nobody read yet goes by its link, as in the sidebar.
    return waitingNow({ workingOn, line, threads, now }).map((one) => ({
      ...one,
      role: unread?.get(one.id) ?? one.role,
    }));
  }, [line, now, threads, unread, workingOn]);
}
