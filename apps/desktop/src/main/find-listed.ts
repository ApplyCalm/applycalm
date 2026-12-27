// The listed page a press on Look here opens (ARCHITECTURE §6.6). It stays held while its site's
// card waits for a yes, so the yes reads that page alone. Stop and a quit end the opening too.
import { lookOf } from "@applycalm/core/job-looks";
import { Effect } from "effect";
import type { LookHere, LookStarted } from "../shared/find-jobs.ts";
import type { PageHold } from "./find-hold.ts";
import type { PageOpened } from "./find-open.ts";
import type { Workspace } from "./workspace.ts";

export interface OpensListed {
  readonly workspace: Workspace;
  /** Opens a page the web search listed beside its list, and answers once it has loaded. */
  readonly openPage: (
    address: string,
    profile: string | null,
    stop?: AbortSignal,
  ) => Promise<PageOpened>;
}

/** Opens the page `page` of `search`, or says why it did not. One that is gone opens nothing. */
export async function opensListed(
  { workspace, openPage }: OpensListed,
  { search, page }: { readonly search: string | null; readonly page: string },
  stop?: AbortSignal,
): Promise<PageOpened> {
  const gone = Effect.succeed(undefined);
  const look = await workspace(
    Effect.catchTag(lookOf(Number(search)), "SearchNotFound", () => gone),
  );
  const listed = look?.pages.find(({ id }) => id === Number(page));
  if (stop?.aborted) return "cancelled";
  if (look === undefined || listed === undefined) return "notOpened";
  return openPage(listed.address, look.profile, stop);
}

/** A press on Look here at work: which search it is for, and how it ends. */
interface Pressed {
  readonly search: string;
  readonly stop: AbortController;
  readonly done: Promise<unknown>;
}

type Held = Pick<LookHere, "search" | "page"> & { readonly hold: PageHold };

/** The page Look here opened last, and the press that opens or reads one now. */
export function listedPages(options: OpensListed) {
  let held: Held | undefined;
  let now: Pressed | undefined;
  let closed = false;
  const drop = () => {
    held?.hold.end();
    held = undefined;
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
    /** Opens the page of `ask`. Their yes to its site finds it open, and never another. */
    open: async (
      { search, page, agreed }: LookHere & { readonly page: string },
      stop: AbortSignal,
    ): Promise<PageOpened> => {
      if (agreed !== null) {
        const same = held?.search === search && held.page === page;
        return same && held?.hold.stands() === true ? held.hold : "away";
      }
      drop();
      const opened = await opensListed(options, { search, page }, stop);
      if (typeof opened !== "string") held = { search, page, hold: opened };
      return opened;
    },
    drop,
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
