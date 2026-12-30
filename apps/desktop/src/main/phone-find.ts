// What a phone the person allowed reads of a search for jobs, and its press on Look again
// (ARCHITECTURE §8). The first yes for a site is given at the computer alone, so a page whose site has
// none is passed and says so.
import { keptOff } from "@applycalm/browser-engine/guard/managed";
import { lookOf } from "@applycalm/core/job-looks";
import { pagesAgain } from "@applycalm/core/look-again";
import { siteAgreed } from "@applycalm/core/look-sites";
import type { LookAsked, PhoneAgent, PhoneLook } from "@applycalm/core/phone-link/find-jobs";
import { Effect } from "effect";
import type { LookStarted } from "../shared/find-jobs.ts";
import { shownAgentOf, startsWithAgent } from "../shared/shown-agent.ts";
import { type Asker, checkStill } from "./asker.ts";
import { opensAt } from "./find-again.ts";
import type { FindFlow } from "./find-flow.ts";
import { openLook } from "./find-here.ts";
import { sinceProfile } from "./find-turns.ts";
import { phoneLook } from "./phone-looks.ts";
import { shownAgent } from "./run-agent.ts";
import { agentIn, type StandIns } from "./stand-in.ts";

export interface PhoneFindOptions extends Pick<StandIns, "workspace" | "agentOf"> {
  readonly flow: Pick<FindFlow, "here" | "busy" | "stop" | "lets" | "settled">;
  /** Ends once every yes given so far has started its jobs, so no list is read in the middle of one. */
  readonly started: () => Promise<unknown>;
  /** Tells the page and the phones that a search changed. */
  readonly changed: () => void;
  readonly failed: (error: unknown) => void;
}

/** A phone's press on Look again, until the look it began is over. */
interface Pressed {
  readonly search: string;
  readonly still: () => boolean;
  /** No page of it is read yet. */
  opening: boolean;
  /** It asked for a look, so one that opens is its own. */
  asks: boolean;
  /** The person pressed Stop, also before the flow knows its pages. */
  stopped: boolean;
}

const gone = () => Effect.succeed(null);

/**
 * The pages of `search` whose site has no yes, and whether that is all of them. No yes helps on a
 * site an organisation keeps the agent off, so the look comes to it and says that instead.
 */
async function withoutYes(workspace: PhoneFindOptions["workspace"], search: number) {
  const pages = await workspace(pagesAgain(search));
  const passes = async ({ site, to }: ReturnType<typeof opensAt>) =>
    keptOff(to) || (await workspace(siteAgreed(site)));
  const agreed = await Promise.all(pages.map((page) => passes(opensAt(page))));
  return {
    skip: pages.flatMap(({ id }, at) => (agreed[at] ? [] : [String(id)])),
    count: pages.length,
  };
}

/**
 * Why a press on `search` read nothing, or undefined where it did, where the person stopped it, or
 * where the computer is at work on that very search, which says for itself what comes of it.
 */
function whyOf(search: string, came: LookStarted, isNoneAgreed: boolean): string | undefined {
  if (came.kind === "looking" || (came.kind === "busy" && came.search === search)) return undefined;
  if (isNoneAgreed) return "needsYes";
  if (came.kind !== "refused") return "busy";
  return came.why === "cancelled" ? undefined : came.why;
}

/** What came of a press: whether its look began, or else why it read nothing. */
interface Came {
  readonly began: boolean;
  readonly why?: string | undefined;
}

/** Looks again at each page of the search whose site has the person's yes. */
async function looksAgain(
  { flow, workspace }: Pick<PhoneFindOptions, "flow" | "workspace">,
  press: Pressed,
): Promise<Came> {
  const { search, still } = press;
  const { skip, count } = await withoutYes(workspace, Number(search));
  for (;;) {
    if (press.stopped || !still()) return { began: false };
    const ask = { search, page: null, wishes: [], agreed: null, more: false, again: true, skip };
    press.asks = true;
    const came = await flow.here(ask);
    if (came.kind !== "ask" || came.page === null)
      return { began: came.kind === "looking", why: whyOf(search, came, skip.length === count) };
    // An address with a yes led to a site with none, whose card only the computer shows.
    flow.lets({ search, page: came.page });
    skip.push(came.page);
  }
}

/** `flow` for the presses at the computer, each of which says for itself what comes of it. */
export const pressedHere = (
  flow: FindFlow,
  { pressed, stop }: Pick<ReturnType<typeof phoneFind>, "pressed" | "stop">,
): FindFlow => {
  const heard =
    <A extends string | { readonly search: string | null }>(
      act: (ask: A) => Promise<LookStarted>,
    ) =>
    (ask: A) => {
      pressed(typeof ask === "string" ? ask : ask.search);
      return act(ask);
    };
  return {
    ...flow,
    search: heard(flow.search),
    here: heard(async (ask) => {
      const { search, skip } = ask;
      let isTaken = true;
      try {
        const came = await flow.here(ask);
        isTaken = came.kind !== "busy";
        return came;
      } finally {
        // A no to the card of a page, whose tab then stays and is the person's again. It holds too
        // when the rest of the press fails, but not when the press was turned away.
        if (isTaken && search !== null) for (const page of skip) flow.lets({ search, page });
      }
    }),
    judge: heard(flow.judge),
    addWish: heard(flow.addWish),
    confirm: heard(flow.confirm),
    stop,
  };
};

/** The one press of a phone that is under way, and why the last one on each search read nothing. */
function presses(options: PhoneFindOptions) {
  const { workspace, flow, changed, failed } = options;
  let now: Pressed | undefined;
  /** Why the last press on a search read nothing. */
  const refusals = new Map<string, string>();
  const looks = async (mine: Pressed) => {
    let came: Came = { began: false, why: "failed" };
    try {
      came = await looksAgain(options, mine);
    } catch (error) {
      failed(error);
    }
    if (came.why !== undefined) refusals.set(mine.search, came.why);
    mine.opening = false;
    // With no look of its own, whatever is at work on the search is the computer's.
    if (!came.began) now = undefined;
    changed();
    await flow.settled();
    if (now === mine) now = undefined;
  };
  return {
    opening: (search: string): boolean => now?.search === search && now.opening,
    refused: (search: string) => refusals.get(search),
    /**
     * Has the computer look at the pages of `search` again. It answers at once, as a page can take
     * longer to open than a phone waits for an answer.
     */
    again: async (search: string, asker: Asker): Promise<LookAsked> => {
      checkStill(asker);
      const busy = now?.opening ? now.search : flow.busy();
      if (busy !== undefined) return { kind: "busy", search: String(busy) };
      const by = { search, still: asker.still };
      const mine: Pressed = { ...by, opening: true, asks: false, stopped: false };
      // Set before anything is waited for, so a second press finds it.
      now = mine;
      refusals.delete(search);
      let isThere = false;
      try {
        isThere = (await workspace(openLook(Number(search)))) !== undefined;
      } finally {
        // Also as the store fails, so the next press finds no look that never began.
        if (!isThere) now = undefined;
      }
      if (!isThere) return { kind: "gone" };
      void looks(mine).catch(failed);
      changed();
      return { kind: "looking" };
    },
    /** A press at the computer began work on it, so what a press on a phone came to before is over. */
    pressed: (search: string | null): void => {
      if (search !== null) refusals.delete(search);
    },
    /** Ends the look of `search`, whoever began it. */
    stop: async (search: string): Promise<void> => {
      if (now?.search === search) now.stopped = true;
      await flow.stop(search);
    },
    /** Ends the look of a phone the person allows no more. */
    phonesChanged: (): void => {
      if (now?.asks === true && !now.still()) void flow.stop(now.search).catch(failed);
    },
  };
}

export function phoneFind(options: PhoneFindOptions) {
  const { workspace, started } = options;
  const { opening, refused, ...acts } = presses(options);
  const agentFor = async (search: string): Promise<PhoneAgent | null> => {
    const agent = await agentIn(options, search);
    return agent.removed ? null : shownAgentOf(startsWithAgent(shownAgent(agent)));
  };
  return {
    ...acts,
    /** The search as the phone draws it, or null once it is gone. */
    read: async (search: string, asker: Asker): Promise<PhoneLook | null> => {
      await started();
      const stored = Effect.flatMap(lookOf(Number(search)), sinceProfile);
      const look = await workspace(Effect.catchTag(stored, "SearchNotFound", gone));
      const agent = look && (await agentFor(search));
      checkStill(asker);
      const now = { opening: opening(search), refused: refused(search), agent };
      return look && phoneLook(look, now);
    },
  };
}
