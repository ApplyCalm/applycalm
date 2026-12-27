// A read of the tab for the person, who points at a field of it, between the agent's own reads and
// acts, and the turns all of them take (snapshot.ts).
import type { WebContents } from "electron";
import type { Page } from "playwright-core";
import type { Seen } from "./elements.ts";
import { type Documents, refsIn, stillShown } from "./frame-refs.ts";
import { asOneTurn } from "./last-few.ts";
import { type Found, forgetFound } from "./marks.ts";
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
    const turn = turns.then(() => asOneTurn(step));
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

/** What a reader keeps of the agent's last read, and of the person's fields in the document. */
export interface KeptRead {
  links: ReadonlyMap<string, string>;
  seen: ReadonlyMap<string, Seen> | undefined;
  /** The document each frame showed. */
  shown: Documents;
  /** How many documents the frames had committed. */
  commits: number;
  /** The refs of the fields found the person's in the document, theirs until another one comes. */
  readonly found: Found;
}

export function forgetRead(kept: KeptRead): void {
  kept.links = new Map();
  kept.seen = undefined;
}

/** The agent's last read: whether a frame may show another document since, and how it is forgotten. */
interface LastRead {
  readonly isOld: () => boolean;
  readonly forget: () => void;
  /** Forgets the page as well: its frames, and the person's fields with the answers they showed. */
  readonly forgetPage: () => void;
  /** Forgets what it showed in the frames that show another document, unless `over` aborts first. */
  readonly forgetOld: (over: AbortSignal) => Promise<void>;
}

/** The last read `kept` holds, where the frames have committed `commits` documents by now. */
export const lastReadOf = (kept: KeptRead, commits: () => number): LastRead => ({
  isOld: () => kept.commits !== commits(),
  forget: () => forgetRead(kept),
  forgetPage: () => {
    forgetRead(kept);
    kept.shown = new Map();
    forgetFound(kept.found);
  },
  forgetOld: async (over) => {
    const same = await stillShown(kept.shown);
    if (over.aborted || kept.seen === undefined) return;
    kept.links = refsIn(kept.links, same);
    kept.seen = refsIn(kept.seen, same);
  },
});

/**
 * A reader's turns, and what forgets its last read in one of them, once every read and act before
 * it has ended. The person's fields stay known, as they guard the next turn, until the page is
 * destroyed, which forgets them too. The reader hears of that until it is `closing`.
 */
export function forgetsInTurn(
  page: WebContents,
  inTurn: InTurn,
  last: LastRead,
  closing: AbortSignal,
) {
  const forget = () => inTurn(async () => last.forget());
  const destroyed = () => void inTurn(async () => last.forgetPage());
  page.once("destroyed", destroyed);
  closing.addEventListener("abort", () => page.off("destroyed", destroyed), { once: true });
  return { inTurn, forget };
}

/** How long the frames have to say whether each still shows its document. */
const FRAMES_MS = 2000;

/**
 * Forgets the refs of each frame that shows another document, once the tab was read for someone
 * else. That read gave them out again, to fields the agent has not seen.
 */
async function leaveOld({ isOld, forget, forgetOld }: LastRead): Promise<void> {
  if (!isOld()) return;
  const left = await within(FRAMES_MS, forgetOld, undefined);
  if ("refused" in left) forget();
}

/** A read, for the agent or aside for the person, and what ends one that ran out of time. */
export function timedReads(connection: Connection, last: LastRead, read: Reads) {
  const { forget } = last;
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
      await leaveOld(last);
    }
  };
  return { agents: (stops?: AbortSignal) => read(false, drop, stops), aside };
}

/** What `read` gives of the tab within `limit` milliseconds, in a turn that already acts on it. */
export const nowOf =
  <A>(last: LastRead, limit: number, read: (tab: Page) => Promise<A>) =>
  async (tab: Page): Promise<A | undefined> => {
    try {
      const now = await within(limit, () => read(tab), undefined);
      return "value" in now ? now.value : undefined;
    } finally {
      await leaveOld(last);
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
