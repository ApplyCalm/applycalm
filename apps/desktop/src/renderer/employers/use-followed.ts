// The employers the person follows, as the main process keeps them, for the page and for the count
// of new jobs that leads to it (ARCHITECTURE §6.4).
import { useEffect, useState } from "react";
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
export function useFollowed(): Followed | undefined {
  const [followed, setFollowed] = useState<Followed>();
  useEffect(() => {
    const reads = latestReads(setFollowed);
    const load = () => void reads.read(readFollowed);
    load();
    const stop = window.applycalm.onFollowedChanged(load);
    return () => {
      reads.stop();
      stop();
    };
  }, []);
  return followed;
}
