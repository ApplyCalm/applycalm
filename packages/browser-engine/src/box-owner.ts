// Whose a box of a page is: the person's to answer, or the agent's, which ApplyCalm closes with
// Cancel (ARCHITECTURE §4.3). A box that is drawn loses nothing, so in doubt it is the person's.
// The presses a form may leave on are the guard's, and presses.ts counts them apart from these.
import type { WebContents } from "electron";
import { agentWorksOn } from "./page-owners.ts";
import {
  agentActsOn,
  agentPresses,
  type Heard,
  type MenuOnly,
  pressesIn,
  type Seen,
} from "./presses.ts";

/** Whose hands a page was in. */
interface Hands {
  /** Who used it last, or neither since the agent's turn began. */
  last: "person" | "agent" | undefined;
  /** How many times the person used it. */
  used: number;
  /** How many acts and moves of the agent's run on it now. */
  steps: number;
}

const hands = new WeakMap<WebContents, Hands>();

function handsOf(page: WebContents): Hands {
  const known = hands.get(page);
  if (known !== undefined) return known;
  const made: Hands = { last: undefined, used: 0, steps: 0 };
  hands.set(page, made);
  return made;
}

/** The person pressed in `page`, or moved it from the browser bar. */
export function byPerson(page: WebContents): void {
  const seen = handsOf(page);
  seen.last = "person";
  seen.used += 1;
}

/**
 * Hears the person's presses in `page` from now on, also those that count for no form while the
 * agent has the tab. A key of `noUse`, such as copy, only asks the app for something.
 */
export function followHands(page: WebContents, noUse: MenuOnly = () => false): void {
  const input = (event: Heard, seen: Seen) => {
    if (pressesIn(event, seen) && !agentPresses(page)) byPerson(page);
  };
  page.on("before-mouse-event", input);
  page.on("before-input-event", (event, key) => {
    if (!noUse(key)) input(event, key);
  });
}

/** An act or a move of the agent's does something to `page`. One refused before that takes nothing. */
export function agentUses(page: WebContents): void {
  handsOf(page).last = "agent";
  agentWorksOn(page);
}

/** Runs `step`, an act or a move of the agent's on `page`. */
export async function byAgent<A>(page: WebContents, step: () => Promise<A>): Promise<A> {
  const seen = handsOf(page);
  seen.steps += 1;
  try {
    return await step();
  } finally {
    seen.steps -= 1;
  }
}

/** `page` starts in the hands that `opener`, which opened it, was in. */
export function inheritHands(opener: WebContents, page: WebContents): void {
  handsOf(page).last = handsOf(opener).last;
}

/** A turn of the agent's begins on `page`, so what the person did there before counts no more. */
export function forgetHands(page: WebContents): void {
  handsOf(page).last = undefined;
}

/** How many times the person has used `page`, so a caller can tell whether they did since. */
export const personsUses = (page: WebContents): number => handsOf(page).used;

/**
 * Whether a box `page` opens now is the person's: one that no act or move of the agent's opened,
 * where they used the page last or no turn at work uses it, as `agentHas` says.
 */
export function boxIsPersons(page: WebContents, agentHas: () => boolean): boolean {
  if (agentActsOn(page)) return false;
  const { last, steps } = handsOf(page);
  return last === "person" || (steps === 0 && !agentHas());
}
