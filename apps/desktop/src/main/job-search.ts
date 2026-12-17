// The search turn of a run that starts from a company and role (ARCHITECTURE §3.3, §5.2): what it
// is told, what the run hears of it, and what its answer becomes. The address it ends with is the
// job's link only when a search of the turn listed that exact address (owner, 2026-12-08).
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { RunEndNote } from "@applycalm/core/run-events";
import { keepFound } from "@applycalm/core/runs";
import type { HarnessTurn } from "@applycalm/harness-bridge/harness";
import { searchTurn } from "@applycalm/harness-bridge/tools/job-task";
import { SENT_MAX } from "../shared/sent-job.ts";
import type { NextTurns } from "./job-next.ts";
import type { TurnEnd } from "./job-turn-end.ts";

// The address is written out with its scheme, as a search lists it: a bare host is no answer.
const WEB = /^https?:\/\//i;

export function searchAddress(address: string) {
  return WEB.test(address) ? addressToOpen(address) : undefined;
}

function sources(listed: readonly string[]) {
  const links = new Set<string>();
  for (const address of listed) {
    if (address.length > SENT_MAX) continue;
    const page = searchAddress(address);
    if (page) links.add(page.href);
  }
  return [...links];
}

/** What a search turn named: the job's page, no page a search listed, or its searches listed none. */
export type Answered =
  | { readonly kind: "found"; readonly link: string }
  | { readonly kind: "noPage" }
  | { readonly kind: "noResults" };

/**
 * The page a search turn named with its last words `answer`: they are one address, and nothing
 * else, that a search of the turn `listed` exactly and that the tab may open. The link is that
 * address as the tab opens it, as a pasted link is kept.
 */
export function answeredPage(answer: string | undefined, listed: readonly string[]): Answered {
  if (listed.length === 0) return { kind: "noResults" };
  const address = answer?.trim() ?? "";
  const opens = address.length <= SENT_MAX ? searchAddress(address) : undefined;
  if (opens === undefined || !listed.includes(address)) return { kind: "noPage" };
  return { kind: "found", link: opens.href };
}

/** One search turn of an application's run: what the agent is told, and what the run hears of it. */
export interface SearchScope {
  readonly application: number;
  readonly turn: Pick<HarnessTurn, "prompt" | "compactPrompt" | "task">;
  readonly search: {
    /** Hears each answer the agent gives. Only its last words count, and none shows in the feed. */
    readonly said: (words: string) => Promise<void>;
    /** Hears the addresses a web search of the turn listed. */
    readonly found: (addresses: readonly string[]) => Promise<void>;
    /**
     * Once the turn ended well, keeps the page it named as the application's link and a step of
     * run `run`, or gives the note that run ends early with.
     */
    readonly settle: (run: number) => Promise<RunEndNote | undefined>;
    /** The application's link once the turn named a page: that page, or one kept before it. */
    readonly link: () => string | undefined;
  };
}

/** The search turn for `application`, which the person named in `words`. */
export function searchScope(
  next: Pick<NextTurns, "workspace" | "changed">,
  application: number,
  words: string,
): SearchScope {
  const listed: string[] = [];
  const heard: { answer?: string; link?: string } = {};
  return {
    application,
    turn: searchTurn(words),
    search: {
      said: (said) => {
        heard.answer = said;
        return Promise.resolve();
      },
      found: (addresses) => {
        listed.push(...addresses);
        return Promise.resolve();
      },
      settle: async (run) => {
        const page = answeredPage(heard.answer, listed);
        if (page.kind !== "found") return { kind: "ended", reason: page.kind };
        // The link an earlier search of the application kept stays, and is the one read next.
        heard.link = await next.workspace(keepFound(application, run, page.link, sources(listed)));
        next.changed(application);
        return undefined;
      },
      link: () => heard.link,
    },
  };
}

/** How a search turn's run ends: as `ended` says, or, for one that ended well, by what it named. */
export async function searchEnd(
  scope: SearchScope,
  run: number,
  ended: TurnEnd,
  openCode = false,
): Promise<TurnEnd> {
  if (ended.state !== "ended" || ended.note !== undefined) return ended;
  const note = await scope.search.settle(run);
  if (openCode && note?.kind === "ended" && note.reason === "noResults")
    return { state: "failed", note: { kind: "ended", reason: "openCodeSearch" } };
  return note === undefined ? ended : { state: "failed", note };
}
