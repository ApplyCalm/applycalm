// The employers the person follows, as the main process keeps them, for the page and for the count
// of new jobs that leads to it (ARCHITECTURE §6.4).
import { useCallback, useEffect, useRef, useState } from "react";
import type { FollowedEmployer } from "../../shared/scout.ts";
import { latestReads } from "../latest.ts";

export const EMPLOYERS_ROUTE = "applications/employers";

export type Followed =
  | { readonly employers: readonly FollowedEmployer[] }
  | { readonly failed: true };

async function readFollowed(): Promise<Followed> {
  try {
    return { employers: await window.applycalm.listFollowed() };
  } catch (error) {
    // The page says they were not read. The cause goes to the developer console.
    console.error(error);
    return { failed: true };
  }
}

/** The followed employers, read again whenever one of them or its jobs change. */
export function useFollowed() {
  const [followed, setFollowed] = useState<Followed>();
  const again = useRef<() => Promise<void>>(undefined);
  useEffect(() => {
    const reads = latestReads(setFollowed);
    const load = () => reads.read(readFollowed);
    again.current = load;
    void load();
    const stop = window.applycalm.onFollowedChanged(() => void load());
    return () => {
      reads.stop();
      stop();
    };
  }, []);
  return { followed, again: useCallback(async () => again.current?.(), []) };
}
