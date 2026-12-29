// The query stays above the pages so opening a result keeps the search (Question 117).
import { useEffect, useRef, useState } from "react";
import type { ListedApplication } from "../../shared/applications.ts";
import { runSearch } from "../applications/search.ts";
import { latestReads } from "../latest.ts";

type Rows = readonly ListedApplication[];
const MINUTE = 60_000;
/** A search that ends before this shows no word of itself. */
const SLOW = 300;

export interface FrameSearch {
  readonly query: string;
  readonly onQuery: (query: string) => void;
  /** The newest change first. Undefined while the search runs or after a failure. */
  readonly found: { readonly rows: Rows; readonly now: Date } | undefined;
  readonly failed: boolean;
  /** The search runs for so long that the list says so. */
  readonly searching: boolean;
}

type Result =
  | { readonly query: string; readonly all: Rows; readonly rows: Rows; readonly now: Date }
  | { readonly query: string; readonly failed: true };

// Publish the list and the matching ids together, so a job change never pairs two different reads.
async function find(query: string, cached: Rows | undefined): Promise<Result> {
  try {
    const [all, match] = await Promise.all([
      cached ?? window.applycalm.listApplications(),
      runSearch(query),
    ]);
    if ("failed" in match) return match;
    return { query, all, rows: all.filter((row) => match.ids.has(row.id)), now: new Date() };
  } catch (error) {
    console.error(error);
    return { query, failed: true };
  }
}

/** Whether `query` has waited for its answer for a while, where it `waits` for one. */
function useSlow(query: string, waits: boolean): boolean {
  const [slow, setSlow] = useState<string>();
  useEffect(() => {
    if (!waits) return undefined;
    const timer = setTimeout(() => setSlow(query), SLOW);
    return () => {
      clearTimeout(timer);
      setSlow(undefined);
    };
  }, [query, waits]);
  return waits && slow === query;
}

export function useSidebarSearch(): FrameSearch {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<Result>();
  const cached = useRef<Rows | undefined>(undefined);
  const trimmed = query.trim();
  useEffect(() => {
    if (trimmed === "") {
      cached.current = undefined;
      return undefined;
    }
    const reads = latestReads<Result>((next) => {
      cached.current = "all" in next ? next.all : undefined;
      setResult(next);
    });
    const run = () => void reads.read(() => find(trimmed, cached.current));
    run();
    const stop = window.applycalm.onJobChanged(() => {
      cached.current = undefined;
      run();
    });
    return () => {
      reads.stop();
      stop();
      setResult(undefined);
    };
  }, [trimmed]);
  const current = result?.query === trimmed ? result : undefined;
  const found = current !== undefined && "rows" in current ? current : undefined;
  const ticking = found !== undefined && found.rows.length > 0;
  useEffect(() => {
    if (!ticking) return undefined;
    const timer = setInterval(() => {
      setResult((last) =>
        last !== undefined && "rows" in last ? { ...last, now: new Date() } : last,
      );
    }, MINUTE);
    return () => clearInterval(timer);
  }, [ticking]);
  const searching = useSlow(trimmed, trimmed !== "" && current === undefined);
  const failed = current !== undefined && "failed" in current;
  return { query, onQuery: setQuery, found, failed, searching };
}
