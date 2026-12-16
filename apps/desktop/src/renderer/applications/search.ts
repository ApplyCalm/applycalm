// The search over every application, which the Applications page and the sidebar both run
// (Question 117).
import { useEffect, useState } from "react";
import { SEARCH_QUERY_MAX } from "../../shared/threads.ts";
import { latestReads } from "../latest.ts";

type SearchState =
  | { readonly query: string; readonly ids: ReadonlySet<string> }
  | { readonly query: string; readonly failed: true };

export async function runSearch(trimmed: string): Promise<SearchState> {
  try {
    const ids = await window.applycalm.searchApplications(trimmed.slice(0, SEARCH_QUERY_MAX));
    return { query: trimmed, ids: new Set(ids) };
  } catch (error) {
    console.error(error);
    return { query: trimmed, failed: true };
  }
}

/** The ids `query` matches, read again whenever an application changes. */
export function useApplicationSearch(query: string): {
  readonly matchedIds: ReadonlySet<string> | undefined;
  readonly searchFailed: boolean;
} {
  const [result, setResult] = useState<SearchState | undefined>(undefined);
  const trimmed = query.trim();
  useEffect(() => {
    if (trimmed === "") return undefined;
    const reads = latestReads(setResult);
    const run = () => reads.read(() => runSearch(trimmed));
    void run();
    const stop = window.applycalm.onJobChanged(() => void run());
    return () => {
      reads.stop();
      stop();
      setResult(undefined);
    };
  }, [trimmed]);
  if (trimmed === "" || result === undefined || result.query !== trimmed) {
    return { matchedIds: undefined, searchFailed: false };
  }
  if ("failed" in result) return { matchedIds: undefined, searchFailed: true };
  return { matchedIds: result.ids, searchFailed: false };
}
