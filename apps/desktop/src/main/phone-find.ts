// What a phone the person allowed reads of a search for jobs, and its press on Look again
// (ARCHITECTURE §8). The first yes for a site is given at the computer alone, so a page whose site has
// none is passed and says so.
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
import { phoneLook } from "./phone-looks.ts";
import { shownAgent } from "./run-agent.ts";
import { agentIn, type StandIns } from "./stand-in.ts";

export interface PhoneFindOptions extends Pick<StandIns, "workspace" | "agentOf"> {
  readonly flow: Pick<FindFlow, "here" | "busy" | "stop" | "settled">;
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
}

const gone = () => Effect.succeed(null);

/** The pages of `search` whose site has no yes, and whether that is all of them. */
async function withoutYes(workspace: PhoneFindOptions["workspace"], search: number) {
  const pages = await workspace(pagesAgain(search));
  const agreed = await Promise.all(pages.map((page) => workspace(siteAgreed(opensAt(page).site))));
  return {
    skip: pages.flatMap(({ id }, at) => (agreed[at] ? [] : [String(id)])),
    count: pages.length,
  };
}

/** Why a press read nothing, or undefined where it did or the person stopped it. */
function whyOf(came: LookStarted, isNoneAgreed: boolean): string | undefined {
  if (came.kind === "looking") return undefined;
  if (isNoneAgreed) return "needsYes";
  if (came.kind !== "refused") return "busy";
  return came.why === "cancelled" ? undefined : came.why;
}

/** Looks again at each page of `search` whose site has the person's yes. */
async function looksAgain(
  { flow, workspace }: Pick<PhoneFindOptions, "flow" | "workspace">,
  { search, still }: Pressed,
): Promise<string | undefined> {
  const { skip, count } = await withoutYes(workspace, Number(search));
  for (;;) {
    if (!still()) return undefined;
    const ask = { search, page: null, wishes: [], agreed: null, more: false, again: true, skip };
    const came = await flow.here(ask);
    // An address with a yes led to a site with none, whose card only the computer shows.
    if (came.kind !== "ask" || came.page === null) return whyOf(came, skip.length === count);
    skip.push(came.page);
  }
}

export function phoneFind(options: PhoneFindOptions) {
  const { workspace, flow, started, changed, failed } = options;
  let now: Pressed | undefined;
  /** Why the last press on a search read nothing. */
  const refusals = new Map<string, string>();
  const looks = async (mine: Pressed) => {
    try {
      const why = await looksAgain(options, mine);
      if (why !== undefined) refusals.set(mine.search, why);
    } catch (error) {
      refusals.set(mine.search, "failed");
      failed(error);
    }
    mine.opening = false;
    changed();
    await flow.settled();
    if (now === mine) now = undefined;
  };
  const agentFor = async (search: string): Promise<PhoneAgent | null> => {
    const agent = await agentIn(options, search);
    return agent.removed ? null : shownAgentOf(startsWithAgent(shownAgent(agent)));
  };
  return {
    /** The search as the phone draws it, or null once it is gone. */
    read: async (search: string, asker: Asker): Promise<PhoneLook | null> => {
      await started();
      const look = await workspace(Effect.catchTag(lookOf(Number(search)), "SearchNotFound", gone));
      const agent = look && (await agentFor(search));
      checkStill(asker);
      const opening = now?.search === search && now.opening;
      return look && phoneLook(look, { opening, refused: refusals.get(search), agent });
    },
    /**
     * Has the computer look at the pages of `search` again. It answers at once, as a page can take
     * longer to open than a phone waits for an answer.
     */
    again: async (search: string, asker: Asker): Promise<LookAsked> => {
      checkStill(asker);
      const busy = now?.opening ? now.search : flow.busy();
      if (busy !== undefined) return { kind: "busy", search: String(busy) };
      const mine: Pressed = { search, still: asker.still, opening: true };
      // Set before anything is waited for, so a second press finds it.
      now = mine;
      refusals.delete(search);
      if ((await workspace(openLook(Number(search)))) === undefined) {
        now = undefined;
        return { kind: "gone" };
      }
      void looks(mine).catch(failed);
      changed();
      return { kind: "looking" };
    },
    /** A look began at the computer, so what a press on a phone came to before is over. */
    pressed: (search: string | null): void => {
      if (search !== null) refusals.delete(search);
    },
    /** Ends the look of a phone the person allows no more. */
    phonesChanged: (): void => {
      if (now !== undefined && !now.still()) void flow.stop(now.search).catch(failed);
    },
  };
}
