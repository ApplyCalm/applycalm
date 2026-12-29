// Something a page reads once as it opens, and again when the person asks after a read that failed.
import { type SetStateAction, useCallback, useEffect, useRef, useState } from "react";
import { latestReads } from "./latest.ts";

/**
 * What `read` gave last, undefined until it first answers, with the ways to change it and to read
 * again. `read` stays the same function, and tells a failure in what it gives. `refresh` takes the
 * place of a read on its way too, and makes the next value of what is on show.
 */
export function useRead<A>(read: () => Promise<A>) {
  const [loaded, setLoaded] = useState<A>();
  type Next = SetStateAction<A | undefined>;
  const reads = useRef(latestReads<Next>(setLoaded));
  const again = useCallback(() => reads.current.read(read), [read]);
  const refresh = useCallback((next: () => Promise<Next>) => reads.current.read(next), []);
  useEffect(() => {
    const reader = latestReads<Next>(setLoaded);
    reads.current = reader;
    void reader.read(read);
    return () => reader.stop();
  }, [read]);
  return { loaded, setLoaded, again, refresh };
}
