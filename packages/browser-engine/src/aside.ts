// A read of the tab for the person, who points at a field of it, between the agent's own reads and
// acts, and the turns all of them take (snapshot.ts).
import type { Page } from "playwright-core";
import type { Snapshot, SnapshotResult } from "./snapshot.ts";

/** What a read for the person gave, or why the page could not be read. */
export type Aside<A> =
  | { readonly value: A }
  | Extract<SnapshotResult, { readonly refused: unknown }>;

/** Reads the tab and runs `use` on what it gave. `over` aborts once nobody waits for it. */
export type ReadsAside = <A>(
  use: (tab: Page, read: Snapshot, over: AbortSignal) => Promise<A>,
  stops?: AbortSignal,
) => Promise<Aside<A>>;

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

/**
 * What `use` gives within `limit` milliseconds, unless `stops` aborts first. A page can leave a
 * question of the app's unanswered, and the agent's next step waits for this turn to end.
 */
async function within<A>(
  limit: number,
  use: (over: AbortSignal) => Promise<A>,
  stops: AbortSignal | undefined,
): Promise<Aside<A>> {
  const late = new AbortController();
  const over = stops === undefined ? late.signal : AbortSignal.any([stops, late.signal]);
  if (over.aborted) return { refused: "page_changed" };
  const { promise: ended, resolve: end } = Promise.withResolvers<undefined>();
  over.addEventListener("abort", () => end(undefined), { once: true });
  const timer = setTimeout(() => late.abort(), limit);
  const using = use(over).then((value) => ({ value }));
  try {
    const given = await Promise.race([using, ended]);
    if (given !== undefined) return given;
    return { refused: late.signal.aborted ? "read_timed_out" : "page_changed" };
  } finally {
    clearTimeout(timer);
  }
}

/** Reads the tab, for the person when `aside`, with `drop` to end a read that ran out of time. */
type Reads = (
  aside: boolean,
  drop: () => Promise<void>,
  stops?: AbortSignal,
) => Promise<SnapshotResult>;

/** Playwright's connection to the tab, which the refs of a read are good on. */
interface Connection {
  readonly current: () => unknown;
  readonly end: () => Promise<void>;
}

/** The agent's last read: whether a frame shows another document since, and how it is forgotten. */
interface LastRead {
  readonly isOld: () => boolean;
  readonly forget: () => void;
}

/** A read, for the agent or aside for the person, and what ends one that ran out of time. */
export function timedReads(connection: Connection, { isOld, forget }: LastRead, read: Reads) {
  const drop = async () => {
    forget();
    await connection.end();
  };
  const aside = async (stops?: AbortSignal) => {
    // The refs of the agent's last read went with its connection, and mean nothing on a new one.
    if (connection.current() === undefined) {
      forget();
      return read(true, drop, stops);
    }
    try {
      // A late read for the person leaves the agent its connection, with the refs it acts by.
      return await read(true, () => Promise.resolve(), stops);
    } finally {
      // The read gave the refs of a frame's old document out again, to fields of its new one.
      if (isOld()) forget();
    }
  };
  return { agents: (stops?: AbortSignal) => read(false, drop, stops), aside };
}

/** What `read` gives of the tab within `limit` milliseconds, in a turn that already acts on it. */
export const nowOf =
  <A>({ isOld, forget }: LastRead, limit: number, read: (tab: Page) => Promise<A>) =>
  async (tab: Page): Promise<A | undefined> => {
    try {
      const now = await within(limit, () => read(tab), undefined);
      return "value" in now ? now.value : undefined;
    } finally {
      // As after a read aside, a frame's old refs could name the fields of its new document.
      if (isOld()) forget();
    }
  };

/** How a read for the person reaches the tab. */
export interface AsideReads {
  readonly inTurn: InTurn;
  readonly read: (stops?: AbortSignal) => Promise<SnapshotResult>;
  readonly connected: () => Promise<{ readonly tab: Page }> | undefined;
  readonly limit: number;
}

/** Reads in a turn of its own, and runs `use` on what that gave in the same turn. */
export const asideOf =
  ({ inTurn, read, connected, limit }: AsideReads): ReadsAside =>
  (use, stops) =>
    inTurn(async () => {
      const result = await read(stops);
      if ("refused" in result) return result;
      const open = await connected();
      if (open === undefined) return { refused: "page_changed" };
      return within(limit, (over) => use(open.tab, result.read, over), stops);
    });
