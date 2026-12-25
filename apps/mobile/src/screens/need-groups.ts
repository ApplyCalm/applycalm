import type { Need } from "./need-lines.ts";

interface Groups {
  readonly ready: readonly Need[];
  readonly answer: readonly Need[];
}

const submits = ({ kind, onComputer }: Need): boolean => kind === "ready" && onComputer !== true;

/** What the person can submit from here, and the rest of what waits, each in the computer's order. */
export function needGroups(waiting: readonly Need[]): Groups {
  return {
    ready: waiting.filter(submits),
    answer: waiting.filter((need) => !submits(need)),
  };
}
