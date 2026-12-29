// One read of a page asks for the elements of the same few texts about twelve times, and finding the
// words over each field's group is most of a read's own work. So a turn of the tab, which is one read
// or one act (aside.ts), keeps the last few. A text may hold what the person typed, so none outlives
// its turn.
import { AsyncLocalStorage } from "node:async_hooks";
import type { ElementLine } from "./elements.ts";
import type { ListButtons } from "./said-before.ts";

const MOST_KEPT = 4;

type Lines = readonly ElementLine[];

/** What one turn keeps, or nothing once it is over, as work it started may go on after it. */
interface Turn {
  kept: Map<string, Lines> | undefined;
}

const turns = new AsyncLocalStorage<Turn>();

/** Runs `step` as one turn, and forgets what it kept as it ends, also when it throws. */
export async function asOneTurn<A>(step: () => Promise<A>): Promise<A> {
  const turn: Turn = { kept: new Map() };
  try {
    return await turns.run(turn, step);
  } finally {
    turn.kept = undefined;
  }
}

/**
 * `workOut`, which works out each of a turn's last few texts once, unless it is given `lists`. This is
 * for `elementLinesOf` alone: a turn has one store, so a second function would get its answers.
 */
export function rememberingLast(workOut: (text: string, lists?: ListButtons) => Lines) {
  return (text: string, lists?: ListButtons): Lines => {
    const kept = lists === undefined ? turns.getStore()?.kept : undefined;
    if (kept === undefined) return workOut(text, lists);
    const lines = kept.get(text) ?? workOut(text);
    // Put last again, as the one read longest ago goes first.
    kept.delete(text);
    kept.set(text, lines);
    for (const oldest of [...kept.keys()].slice(0, -MOST_KEPT)) kept.delete(oldest);
    return lines;
  };
}
