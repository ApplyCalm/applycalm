// The messages the command line tool hands to the open app (ARCHITECTURE §9). A second start of the
// program is the way the system has for it, which only the person's own programs can use.
import type { Handover } from "./words.ts";

/** How many messages wait at most while the app starts. One more is not taken. */
export const MOST_KEPT = 20;
/**
 * How long after the tool handed a message over the app still takes it. The tool waits longer than
 * that (run.ts), so one it says did not arrive never comes later.
 */
export const TAKEN_MS = 20_000;

/** Takes a message. `inTime` tells whether the tool still waits for it. */
type Take = (message: Handover, inTime: () => boolean) => void;

/** Keeps the messages that come before the app is open, and gives it each one in its order. */
export function handoverKeeper(now: () => number = Date.now) {
  const kept: Handover[] = [];
  let take: Take | undefined;
  let state: "keeps" | "keepsNone" | "open" = "keeps";
  const given = (message: Handover) => {
    const inTime = () => now() - message.at <= TAKEN_MS;
    if (inTime()) take?.(message, inTime);
  };
  return {
    came: (message: Handover): void => {
      if (state === "open") given(message);
      else if (state === "keeps" && kept.length < MOST_KEPT) kept.push(message);
    },
    /** Drops every message until the app is open, as its number may name another job there. */
    keepNone: (): void => {
      kept.length = 0;
      state = "keepsNone";
    },
    /** Names what takes the messages, once the app is open. */
    serve: (taker: Take): void => {
      take = taker;
    },
    /** The start worked, and what goes on by itself has its place, so messages are taken now. */
    open: (): void => {
      state = "open";
      for (const message of kept.splice(0)) given(message);
    },
  };
}

/** The messages for this program, which job-links.ts hears from before it holds the app's lock. */
export const handovers = handoverKeeper();
