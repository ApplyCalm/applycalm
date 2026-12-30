// The listed page a press on Read its jobs opens (ARCHITECTURE §6.6). It stays held while its site's
// card waits for a yes, so the yes reads that page alone. Stop and a quit end the opening too.
import { keptOff } from "@applycalm/browser-engine/guard/managed";
import { lookOf } from "@applycalm/core/job-looks";
import { Effect } from "effect";
import type { LookHere, LookStarted } from "../shared/find-jobs.ts";
import { opensAt } from "./find-again.ts";
import type { ListBehind, NotBehind, OpenedPage, OpenHow, PageOpened } from "./find-open.ts";
import type { OpenPage } from "./find-page.ts";
import type { Workspace } from "./workspace.ts";

export interface OpensListed {
  readonly workspace: Workspace;
  /** Opens a page the web search listed beside its list, and answers once it has loaded. */
  readonly openPage: (
    address: string,
    profile: string | null,
    how?: OpenHow,
  ) => Promise<PageOpened>;
  /**
   * Opens a list anew in a tab of its own, for a look again that goes on by itself. The tab the
   * person looks at stays on show, unless it is the one the look read last, `after` which this comes.
   */
  readonly openBehind: (
    address: string,
    profile: string | null,
    how: { readonly stop: AbortSignal; readonly after: number | undefined },
  ) => Promise<(ListBehind & { readonly page: OpenPage }) | NotBehind>;
}

interface Listed {
  readonly search: string | null;
  readonly page: string;
}

/** Where the page `page` of `search` opens, or undefined for one that is gone. */
async function whereListed(
  workspace: Workspace,
  { search, page }: Listed,
  anew: boolean | undefined,
) {
  const gone = Effect.succeed(undefined);
  const look = await workspace(
    Effect.catchTag(lookOf(Number(search)), "SearchNotFound", () => gone),
  );
  const listed = look?.pages.find(({ id }) => id === Number(page));
  if (look === undefined || listed === undefined) return undefined;
  // A look again knows where the address leads, and opens the site that has the person's yes.
  const address = anew ? opensAt(listed).to : listed.address;
  return { address, profile: listed.profile ?? look.profile };
}

type Opens = Pick<OpensListed, "workspace" | "openPage">;

/** Opens a listed page for the person to look at, or says why it did not. */
export async function opensListed({ workspace, openPage }: Opens, row: Listed) {
  const at = await whereListed(workspace, row, false);
  return at === undefined ? "notOpened" : openPage(at.address, at.profile);
}

/** The same for the agent to read, which a site an organisation keeps it off is not opened for. */
async function opensToRead({ workspace, openPage }: Opens, row: Listed, how: OpenHow) {
  const at = await whereListed(workspace, row, how.anew);
  if (how.stop?.aborted) return "cancelled";
  if (at === undefined) return "notOpened";
  return keptOff(at.address) ? "keptOff" : openPage(at.address, at.profile, how);
}

/** A press on Read its jobs at work: which search it is for, and how it ends. */
interface Pressed {
  readonly search: string;
  readonly stop: AbortController;
  readonly done: Promise<unknown>;
}

type Held = Pick<LookHere, "search" | "page"> & { readonly hold: OpenedPage };

/** The listed page the app opened, and what stops its read. */
export interface Opened {
  readonly hold: OpenedPage;
  readonly stop: AbortSignal;
}

/** What came of an opened page, unless a Stop or a move ended it. A card would stand beside another. */
function stillSo<R extends { readonly kind: string }>(came: R, { hold, stop }: Opened) {
  // What was read is that page's, whatever is on show now.
  if (came.kind === "read") return came;
  if (stop.aborted) return { kind: "refused", why: "cancelled" } as const;
  return hold.stands() ? came : ({ kind: "refused", why: "away" } as const);
}

/** The page a yes to a site's card is for, while it still stands. */
function stillHeld(held: Held | undefined, { search, page }: Omit<Held, "hold">): PageOpened {
  const same = held?.search === search && held.page === page;
  return same && held.hold.stands() ? held.hold : "away";
}

/** The one page that stays held while its site's card waits. */
function heldPage() {
  let held: Held | undefined;
  const drop = () => {
    held?.hold.end();
    held = undefined;
  };
  return {
    drop,
    keeps: (one: Held) => {
      held = one;
    },
    /** The page of a yes to the card of `row`, while it still stands. */
    still: (row: Omit<Held, "hold">) => stillHeld(held, row),
    /** Lets go of the page of `row`, as nobody answers its card. Its tab stays. */
    lets: ({ search, page }: Omit<Held, "hold">): void => {
      if (held?.search === search && held.page === page) drop();
    },
    /** The same for a page of `search`, which is gone. */
    letsAll: (search: string): void => {
      if (held?.search === search) drop();
    },
  };
}

/** What `reads` makes of an opened page, which stays held only while its site's card waits. */
async function readsHeld<R extends { readonly kind: string }>(
  opened: Opened,
  reads: (opened: Opened) => Promise<R>,
  drop: () => void,
) {
  let waits = false;
  try {
    const page = stillSo(await reads(opened), opened);
    waits = page.kind === "ask";
    return page;
  } finally {
    if (!waits) drop();
  }
}

/** The page Read its jobs opened last, and the press that opens or reads one now. */
export function listedPages(options: OpensListed) {
  const { drop, keeps, still, lets, letsAll } = heldPage();
  let now: Pressed | undefined;
  let closed = false;
  /** Opens the page of `ask`. Their yes to its site finds it open, and never another. */
  const open = async (
    { search, page, agreed, again }: LookHere & { readonly page: string },
    stop: AbortSignal,
  ): Promise<PageOpened | "keptOff"> => {
    if (agreed !== null) return still({ search, page });
    drop();
    const opened = await opensToRead(options, { search, page }, { stop, anew: again });
    if (typeof opened !== "string") keeps({ search, page, hold: opened });
    return opened;
  };
  return {
    /** The search whose page opens or is read now, before its look is at work. */
    busy: () => now?.search,
    /** Runs `press`, the press of `ask`, which its signal ends. */
    pressed: async (
      { search }: LookHere,
      press: (stop: AbortSignal) => Promise<LookStarted>,
    ): Promise<LookStarted> => {
      const stop = new AbortController();
      if (closed) stop.abort();
      const done = press(stop.signal);
      const mine = { search: String(search), stop, done };
      now = mine;
      try {
        return await done;
      } finally {
        if (now === mine) now = undefined;
      }
    },
    /** Has `reads` read the page of `ask`: the one on show, or the listed one it names. */
    reads: async <R extends { readonly kind: string }>(
      ask: LookHere,
      stop: AbortSignal,
      reads: (opened: Opened | undefined) => Promise<R>,
    ) => {
      if (ask.page === null) return reads(undefined);
      const hold = await open({ ...ask, page: ask.page }, stop);
      if (typeof hold === "string") return { kind: "refused", why: hold } as const;
      return readsHeld({ hold, stop }, reads, drop);
    },
    /** Whether the page `page` of `search`, whose card waits, is still the one on show. */
    holds: (row: Omit<Held, "hold">): boolean => typeof still(row) !== "string",
    lets,
    letsAll,
    /** Ends the press for `search`, or any, and answers once it has ended. */
    stop: async (search?: string) => {
      if (now === undefined || (search !== undefined && now.search !== search)) return;
      now.stop.abort();
      await Promise.allSettled([now.done]);
    },
    close: () => {
      closed = true;
      now?.stop.abort();
      drop();
    },
  };
}
