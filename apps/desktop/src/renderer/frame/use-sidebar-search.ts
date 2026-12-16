// The sidebar's search over every application, as T3 Code's sidebar search (Question 117). It
// lives above the pages, so the words stay while a result opens another page.
import { useEffect, useState } from "react";
import type { ListedApplication } from "../../shared/applications.ts";
import { useApplicationSearch } from "../applications/search.ts";
import { latestReads } from "../latest.ts";

/** What the frame's sidebar searches with, and what it found. */
export interface FrameSearch {
  readonly query: string;
  readonly onQuery: (query: string) => void;
  /**
   * Every application the words match, the one changed last first, and when they were read, which
   * each row's last change counts from. Undefined while the search runs.
   */
  readonly found: { readonly rows: readonly ListedApplication[]; readonly now: Date } | undefined;
  readonly failed: boolean;
}

type Listed =
  | { readonly rows: readonly ListedApplication[]; readonly now: Date }
  | { readonly failed: true };

async function readListed(): Promise<Listed> {
  try {
    return { rows: await window.applycalm.listApplications(), now: new Date() };
  } catch (error) {
    console.error(error);
    return { failed: true };
  }
}

/** Every application while the search holds words, read again whenever one changes. */
function useListed(searching: boolean): Listed | undefined {
  const [listed, setListed] = useState<Listed | undefined>(undefined);
  useEffect(() => {
    if (!searching) return undefined;
    const reads = latestReads(setListed);
    const read = () => void reads.read(readListed);
    read();
    const stop = window.applycalm.onJobChanged(read);
    return () => {
      reads.stop();
      stop();
      setListed(undefined);
    };
  }, [searching]);
  return listed;
}

export function useSidebarSearch(): FrameSearch {
  const [query, setQuery] = useState("");
  const { matchedIds, searchFailed } = useApplicationSearch(query);
  const listed = useListed(query.trim() !== "");
  const failed = searchFailed || (listed !== undefined && "failed" in listed);
  const found =
    listed === undefined || "failed" in listed || matchedIds === undefined
      ? undefined
      : { rows: listed.rows.filter((row) => matchedIds.has(row.id)), now: listed.now };
  return { query, onQuery: setQuery, found, failed };
}
