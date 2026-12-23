// A read of the tab for the person, who points at a field of it, between the agent's own reads and
// acts, and the turns all of them take (snapshot.ts).
import type { Page } from "playwright-core";
import type { Snapshot, SnapshotResult } from "./snapshot.ts";

/** What a read for the person gave, or why the page could not be read. */
export type Aside<A> =
  | { readonly value: A }
  | Extract<SnapshotResult, { readonly refused: unknown }>;

type InTurn = <A>(step: () => Promise<A>) => Promise<A>;

/** Runs each step it is given once every step before it has ended. */
export function takingTurns(): InTurn {
  let turns: Promise<unknown> = Promise.resolve();
  return (step) => {
    const turn = turns.then(step);
    turns = Promise.allSettled([turn]);
    return turn;
  };
}

/** Reads with `read` in a turn of its own, and runs `use` on what it gave in the same turn. */
export const asideOf =
  (
    inTurn: InTurn,
    read: () => Promise<SnapshotResult>,
    connected: () => Promise<{ readonly tab: Page }> | undefined,
  ) =>
  <A>(use: (tab: Page, read: Snapshot) => Promise<A>): Promise<Aside<A>> =>
    inTurn(async () => {
      const result = await read();
      if ("refused" in result) return result;
      const open = await connected();
      if (open === undefined) return { refused: "page_changed" };
      return { value: await use(open.tab, result.read) };
    });
