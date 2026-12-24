// The messages the command line tool hands to the open app (ARCHITECTURE §9). A second start of the
// program is the way the system has for it, which only the person's own programs can use.
import type { Handover } from "./words.ts";

/** How many messages wait at most while the app starts. The tool says of one more that it is unsure. */
export const MOST_KEPT = 20;

/** Keeps the messages that come before the app can take them, and gives it each one in its order. */
export function handoverKeeper() {
  const kept: Handover[] = [];
  let take: ((message: Handover) => void) | undefined;
  return {
    came: (message: Handover): void => {
      if (take !== undefined) take(message);
      else if (kept.length < MOST_KEPT) kept.push(message);
    },
    serve: (said: (message: Handover) => void): void => {
      take = said;
      for (const message of kept.splice(0)) said(message);
    },
  };
}

/** The messages for this program, which job-links.ts hears from before it holds the app's lock. */
export const handovers = handoverKeeper();
