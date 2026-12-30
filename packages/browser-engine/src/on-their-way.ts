// What the person's own press or their Send it let go and no site answered yet, by the tab that sent
// it. An application's tabs stay in their browser profile meanwhile (ARCHITECTURE §4.1), as closing
// one would drop its form. It only looks on: the guard has decided before it is told.
import { counts } from "./agent-press.ts";
import type { Left } from "./send-watch.ts";

const READS = new Set(["GET", "HEAD", "OPTIONS"]);
// A page hears no answer to these, so none tells of a form.
const REPORTS = new Set(["ping", "cspReport"]);

// A form can go in more than one request, as its file does first. What the page saves by itself
// longer than this after the press is no part of it.
const LATER_WITHIN_MS = 60_000;
// After its last answer the form may still follow its file, as long as a page has to say thanks.
const FOLLOWS_WITHIN_MS = 10_000;

/** A request that sends something, as it leaves. */
interface Leaves {
  readonly id: number;
  readonly tab: number;
  /** Whether it left on the person's press, and not by the page alone. */
  readonly pressed: boolean;
  readonly at: number;
}

/**
 * Whether `left` asks only for a page, or tells a counter of the visit. A form that carries its
 * fields in its address looks the same here (form-answers.ts).
 */
export const sendsNothing = ({ method, type = "", url }: Left): boolean =>
  READS.has(method) || REPORTS.has(type) || counts(url);

/** Whether one of `sent`, each by its id with its tab, left `tab`. */
const isIn = (sent: ReadonlyMap<number, number>, tab: number): boolean =>
  [...sent.values()].includes(tab);

export function onTheirWay() {
  // Chromium numbers each request once for every session, so profiles never share an id.
  const tabs = new Map<number, number>();
  // When something last left each tab on a press of the person's.
  const began = new Map<number, number>();
  // The tabs answered so short a time ago, and what left them in it, which begins no such time anew:
  // a page that saves for ever would keep its tab for ever.
  const quiet = new Map<number, ReturnType<typeof setTimeout>>();
  const late = new Map<number, number>();
  const hearers = new Set<() => void>();
  const tell = () => {
    for (const hear of hearers) hear();
  };
  const rests = (tab: number) => {
    clearTimeout(quiet.get(tab));
    const over = () => {
      quiet.delete(tab);
      tell();
    };
    quiet.set(tab, setTimeout(over, FOLLOWS_WITHIN_MS));
  };
  return {
    left: ({ id, tab, pressed, at }: Leaves): void => {
      if (pressed) {
        for (const [one, when] of began) if (at - when > LATER_WITHIN_MS) began.delete(one);
        began.set(tab, at);
      }
      if (at - (began.get(tab) ?? -Infinity) <= LATER_WITHIN_MS) tabs.set(id, tab);
      else if (quiet.has(tab)) late.set(id, tab);
    },
    /** Its site answered, or it failed. */
    over: (id: number): void => {
      const tab = tabs.get(id);
      if (tab !== undefined) rests(tab);
      // One moved on after a newer press is in both.
      const [now, then] = [tabs.delete(id), late.delete(id)];
      if (now || then) tell();
    },
    /**
     * Whether a close of `tab` could drop a form: something it sent has no answer yet, or had one so
     * short a time ago that the form may still follow its file.
     */
    holds: (tab: number): boolean => isIn(tabs, tab) || quiet.has(tab) || isIn(late, tab),
    /** Calls `hear` after each answer and as a tab `holds` no more, until what it gives is run. */
    onOver: (hear: () => void) => {
      hearers.add(hear);
      return () => void hearers.delete(hear);
    },
    /** Whether one of `asked` sent something that has no answer yet. */
    anyOf: (asked: Iterable<number>): boolean => {
      const sent = new Set(tabs.values());
      return [...asked].some((tab) => sent.has(tab));
    },
  };
}

/** What is on its way in every tab. */
export const way = onTheirWay();
