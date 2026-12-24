// What the person's own press or their Send it let go and no site answered yet, by the tab that
// sent it. An application's tabs stay in their browser profile meanwhile (ARCHITECTURE §4.1), as
// closing one would drop its form. It only looks on: the guard has decided before it is told.
import { counts } from "./agent-press.ts";
import type { Left } from "./send-watch.ts";

const READS = new Set(["GET", "HEAD", "OPTIONS"]);
// A page hears no answer to these, so none tells of a form.
const REPORTS = new Set(["ping", "cspReport"]);

/** Whether `left` asks only for a page, or tells a counter of the visit, so it sends no form. */
export const sendsNothing = ({ method, type = "", url }: Left): boolean =>
  READS.has(method) || REPORTS.has(type) || counts(url);

export function onTheirWay() {
  // Chromium numbers each request once for every session, so profiles never share an id.
  const tabs = new Map<number, number>();
  return {
    /** The request `id` left the tab `tab`. */
    left: (id: number, tab: number): void => void tabs.set(id, tab),
    /** Its site answered, or it failed. */
    over: (id: number): void => void tabs.delete(id),
    /** Whether one of `asked` sent something that has no answer yet. */
    anyOf: (asked: Iterable<number>): boolean => {
      const sent = new Set(tabs.values());
      return [...asked].some((tab) => sent.has(tab));
    },
  };
}
