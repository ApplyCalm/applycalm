import { useEffect, useState } from "react";
import { duration } from "../format.ts";
import { useLocale } from "../i18n.ts";

/** How long work that began at `since` has run, counted on while it shows. */
export function useRunning(since: Date | undefined): string {
  const locale = useLocale();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const ran = since === undefined ? 0 : now - since.getTime();
  return duration(Math.max(0, Math.floor(ran / 1000)), locale);
}
