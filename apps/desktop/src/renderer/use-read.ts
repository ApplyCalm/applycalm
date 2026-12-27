// Something a page reads once as it opens, and again when the person asks after a read that failed.
import { useCallback, useEffect, useRef, useState } from "react";
import { latestReads } from "./latest.ts";

/**
 * What `read` gave last, undefined until it first answers, with the ways to change it and to read
 * again. `read` stays the same function, and tells a failure in what it gives.
 */
export function useRead<A>(read: () => Promise<A>) {
  const [loaded, setLoaded] = useState<A>();
  const reads = useRef(latestReads<A>(setLoaded));
  const again = useCallback(() => reads.current.read(read), [read]);
  useEffect(() => {
    const reader = latestReads<A>(setLoaded);
    reads.current = reader;
    void reader.read(read);
    return () => reader.stop();
  }, [read]);
  return { loaded, setLoaded, again };
}
