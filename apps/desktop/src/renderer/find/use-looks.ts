// The searches for jobs and the list of each, as the main process keeps them (ARCHITECTURE §6.6).
import { useCallback, useEffect, useRef, useState } from "react";
import type { ListedLook, Look } from "../../shared/find-jobs.ts";
import { type LatestReads, latestReads } from "../latest.ts";

/** What was read, or that it could not be. */
export type Seen<A> = { readonly value: A } | { readonly failed: true };

async function seen<A>(read: () => Promise<A>): Promise<Seen<A>> {
  try {
    return { value: await read() };
  } catch (error) {
    // The page says it was not read, with a button that reads it again.
    window.reportError(error);
    return { failed: true };
  }
}

/** Reads once and again whenever a search changes. `read` stays the same between renders. */
function useSeen<A>(read: () => Promise<A>) {
  const [now, setNow] = useState<Seen<A>>();
  const reads = useRef<LatestReads<Seen<A>> | undefined>(undefined);
  const again = useCallback(() => void reads.current?.read(() => seen(read)), [read]);
  useEffect(() => {
    const latest = latestReads<Seen<A>>(setNow);
    reads.current = latest;
    again();
    const stops = [
      window.applycalm.onLooksChanged(again),
      // A search is deleted or renamed from the sidebar too.
      window.applycalm.onSearchesChanged(again),
    ];
    return () => {
      latest.stop();
      for (const stop of stops) stop();
    };
  }, [again]);
  return { now, again };
}

const readLooks = (): Promise<readonly ListedLook[]> => window.applycalm.listLooks();

export const useLooks = () => useSeen(readLooks);

/** The list of `search`, null once the search is gone. */
export function useLook(search: string) {
  const read = useCallback((): Promise<Look | null> => window.applycalm.getLook(search), [search]);
  return useSeen(read);
}
