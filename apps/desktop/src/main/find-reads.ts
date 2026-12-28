// The reading of a list, page after page (ARCHITECTURE §6.6): a turn reads what the page shows, the
// app shows more of it, and so on until the look has its jobs or something ends it. The jobs are
// judged once, after that.
import { JOBS_MAX } from "@applycalm/core/job-groups";
import { allAddresses } from "@applycalm/core/found-jobs";
import { keepRead, type LookEnd, lookOf } from "@applycalm/core/job-looks";
import { endRead, leftList, type ListGoesOn, morePart, nextPage } from "@applycalm/core/look-more";
import type { AgentTurnOptions } from "./cv-import-flow.ts";
import { linksIn, type ListAhead, type ListNext } from "./find-more.ts";
import type { ListRead } from "./find-page.ts";
import { type Asked, endOf, failedBy, type Rest } from "./find-steps.ts";
import { readingTurn, type TurnHow } from "./find-turns.ts";
import type { Workspace } from "./workspace.ts";

// A site may show page after page of jobs the list has from before, and each takes a turn.
const KNOWN_MAX = 5;
/** How many questions about the postings one press asks, however many pages it reads. */
const ASKED_MAX = 3;

export interface ReadsOptions extends AgentTurnOptions {
  readonly workspace: Workspace;
  readonly changed: () => void;
  readonly failed: (error: unknown) => void;
}

/** What a press gives to read. */
export interface ToRead {
  readonly read: ListRead;
  /** Whether it goes on with the list the look read last. */
  readonly later: boolean;
  /** Whether the look has every job the page showed, so more is shown before a turn reads it. */
  readonly known: boolean;
  /** What a look again at pages read before knows of the list, or nothing for another press. */
  readonly again?: Again | undefined;
  /** Follows the list at `address` in its tab, or nothing when it stands in none of its own. */
  readonly follow: (address: string) => Promise<ListAhead | undefined>;
}

/** A look again, which ends at the jobs from before it (find-again.ts). */
export interface Again {
  /** The addresses of the jobs from before for this list, where its reading ends. */
  readonly before: ReadonlySet<string>;
  /**
   * Those of every job the search had as this list began: from a look cut short, and from the lists
   * this press read before it, which may share a part with it.
   */
  readonly had: ReadonlySet<string>;
  /** How many new jobs the pages before this one gave. */
  readonly fresh: number;
  /** Goes on past a page that shows no jobs now. */
  readonly noList: () => Promise<void>;
}

/** Where the reading of one press stands. */
interface Stand {
  now: ListRead;
  /** Whether the app's press brought that page or part, and whether it has another address. */
  came: "as it was" | "more of it" | "next page";
  later: boolean;
  known: boolean;
  /** How many jobs the press gave that the look had not. */
  fresh: number;
  /** How many questions it asked. */
  asked: number;
  presses: number;
  /** Whether a turn found a job in that page or part, which may be read in more than one. */
  gave: boolean;
  /** The links that page or part brought. */
  brought: ReadonlySet<string>;
  /** Whether a page was longer than a turn is given, and its first part gave no way to the rest. */
  unread: boolean;
  /** How many pages and parts with nothing but jobs from before the press it passed. */
  passed: number;
  /** Why the reading ended. */
  ends: ListGoesOn | undefined;
  /** The jobs the look had as the person pressed, once a turn read a page. */
  before: ReadonlySet<string> | undefined;
  /** What a look again knows, whose reading ends where the list comes to those. */
  readonly again: Again | undefined;
  /** The addresses of the jobs its turns found. */
  readonly found: Set<string>;
  /** Why the tab is the person's again, once it is. */
  left: ListGoesOn | undefined;
  readonly seen: Set<string>;
}

const beginsWith = ({ read, later, known, again }: ToRead): Stand => ({
  now: read,
  came: "as it was",
  later,
  known,
  fresh: again?.fresh ?? 0,
  asked: 0,
  presses: 0,
  gave: false,
  brought: new Set(),
  unread: false,
  passed: 0,
  ends: undefined,
  before: again?.before,
  again,
  found: new Set(),
  left: undefined,
  seen: new Set([read.address]),
});

/** What one turn made of a page. */
interface Kept {
  /** How many of its jobs were new to the look. */
  readonly fresh: number;
  /** How many jobs of the page the look has not. */
  readonly left: number;
  /** Whether the agent gave all it may, which is a press's share. */
  readonly full: boolean;
  /** Whether some were left out for want of room, though those taken may have been no new jobs. */
  readonly cutOff: boolean;
}

const addressesOf = (jobs: readonly { readonly address: string }[]) =>
  new Set(jobs.map(({ address }) => address));

const HAS_ITS_JOBS = ({ fresh }: Stand, { full }: Pick<Kept, "full">) => full || fresh >= JOBS_MAX;

/** Has a turn read the page `at` stands on, and keeps what it found, or says how the look ended. */
async function readsPage(
  { workspace, ...options }: ReadsOptions,
  search: number,
  at: Stand,
  how: TurnHow,
): Promise<Kept | { readonly over: Parameters<typeof endOf>[0] | "noList" }> {
  const look = await workspace(lookOf(search));
  const { page } = at.now;
  const turned = await readingTurn(options, at.now, look, how);
  if (turned.kind !== "found") return { over: turned };
  const { full, ...found } = turned.found;
  const had = allAddresses(look.jobs);
  at.before ??= had;
  const isNew = [...addressesOf(found.jobs)].filter((address) => !had.has(address));
  const taken = new Set(isNew.slice(0, JOBS_MAX - at.fresh));
  const jobs = found.jobs.filter(({ address }) => had.has(address) || taken.has(address));
  const { read: onPage, left } = page.standing(had.union(taken));
  // An agent that gave fewer than it may left the other links out, as they are no jobs.
  const beyond = isNew.length - taken.size;
  const leftOnPage = full || page.cut ? Math.max(left, beyond) : beyond;
  at.gave ||= taken.size > 0;
  const none = jobs.length === 0 && !page.had && at.came === "as it was";
  for (const { address } of jobs) at.found.add(address);
  // One that is on another site too is not new, which only the list knows.
  const room = none || full ? 0 : JOBS_MAX - at.fresh;
  const met = new Set(look.filters.map(({ label }) => label));
  const asks = [...new Set(found.questions).difference(met)].slice(0, ASKED_MAX - at.asked);
  at.asked += asks.length;
  const kept = { ...found, questions: asks, jobs, onPage, leftOnPage, later: at.later, room };
  // Also with none to list, as the page may have jobs with no link of their own.
  at.fresh += await workspace(keepRead(search, kept));
  if (none) return { over: "noList" };
  return { fresh: taken.size, left: leftOnPage, full, cutOff: beyond > 0 };
}

/** The list as it goes on, until `stop` aborts. */
interface Ahead {
  readonly ahead: ListAhead | undefined;
  readonly stop: AbortSignal;
}

/** Shows more of the list `at` stands on, or says why the reading ends there. */
async function showsMore(
  { workspace }: ReadsOptions,
  search: number,
  at: Stand,
  { ahead, stop }: Ahead,
): Promise<ListNext> {
  if (ahead === undefined) return { ends: "byHand" };
  const had = allAddresses((await workspace(lookOf(search))).jobs);
  const next = await ahead.next({ had, most: JOBS_MAX - at.presses, stop });
  at.presses += 1;
  if ("ends" in next) return next;
  at.gave = false;
  at.came = "more of it";
  at.brought = linksIn(next).difference(linksIn(at.now));
  if (next.address === at.now.address) {
    await workspace(morePart(search));
    return next;
  }
  // The list goes round in a circle.
  if (at.seen.has(next.address)) return { ends: "end" };
  at.came = "next page";
  at.brought = linksIn(next);
  at.seen.add(next.address);
  await workspace(nextPage(search, next));
  return next;
}

/** Why the reading ends at what a press showed, as it gave no new job, or nothing to go on. */
function endsThere(at: Stand): ListGoesOn | undefined {
  if (at.came === "as it was" || at.gave) return undefined;
  if (!at.brought.isDisjointFrom(at.before ?? new Set())) {
    at.passed += 1;
    return at.passed > KNOWN_MAX ? "more" : undefined;
  }
  // A look cut short had them, or a list read before this one, and what comes after was not read.
  if (at.again !== undefined && !at.brought.isDisjointFrom(at.again.had)) return undefined;
  return at.came === "next page" && !at.now.page.had ? "empty" : "end";
}

/** Whether the last job the page shows is one from before the press, as lists begin with the newest. */
function meetsSeen({ now: { page }, before = new Set(), found, again }: Stand): boolean {
  // A new job may have an address of another shape than those before it.
  const jobs = page.jobLinks(before.union(found).union(again?.had ?? new Set()));
  let last: string | undefined;
  for (let link = 1, to = page.address(link); to !== undefined; to = page.address(++link))
    if (jobs.has(to)) last = to;
  return last !== undefined && before.has(last);
}

/** What comes after the page `at` stands on, of which a turn `kept` what it found. */
async function comesNext(
  options: ReadsOptions,
  search: number,
  at: Stand,
  { kept, ...goesOn }: Ahead & { readonly kept: Kept | undefined },
): Promise<ListNext> {
  const { ahead, stop } = goesOn;
  if (kept !== undefined) {
    if (kept.cutOff) return { ends: "more" };
    const hasThem = HAS_ITS_JOBS(at, kept);
    if (hasThem && (kept.left > 0 || ahead === undefined)) return { ends: "more" };
    const had = allAddresses((await options.workspace(lookOf(search))).jobs);
    if (hasThem) return { ends: (await ahead?.after({ had, stop })) ?? "more" };
    const ends = endsThere(at);
    if (ends !== undefined) return { ends };
    // The agent was given the first part of a long page alone. With no new job in it, another read
    // would give the same part.
    at.unread ||= at.now.page.cut && kept.left > 0 && kept.fresh === 0;
    if (at.now.page.cut && kept.left > 0 && kept.fresh > 0)
      return ahead === undefined ? { ends: "more" } : ahead.again({ had, stop });
    if (at.again !== undefined && meetsSeen(at)) return { ends: "seen" };
  }
  return showsMore(options, search, at, goesOn);
}

/** Why the list ended, which a look again never calls read to its end with a part of it unread. */
const endedBy = ({ unread, again }: Stand, ends: ListGoesOn): ListGoesOn =>
  unread && again !== undefined && (ends === "seen" || ends === "end") ? "more" : ends;

/** Whether turns read the list as far as it was to be read, and it had no job the look had not. */
const foundNothing = ({ fresh, before, ends }: Stand): boolean =>
  fresh === 0 && before !== undefined && (ends === "more" || ends === "end");

/** Has the person hear at once that the list was left, though the AI may still sort a part of it. */
async function tellsLeft(
  { workspace, changed, failed }: ReadsOptions,
  search: number,
  { follows, at }: { readonly follows: Promise<ListAhead | undefined>; readonly at: Stand },
): Promise<ListAhead | undefined> {
  const ahead = await follows;
  ahead?.onLeft((why) => {
    at.left = why;
    workspace(leftList(search, why)).then(changed, failed);
  });
  return ahead;
}

/** Reads the list `begun` with into the look of `search`, and has `judges` compare its jobs. */
export function readsList(
  options: ReadsOptions,
  search: number,
  begun: ToRead,
  judges: Rest,
): Rest {
  const { workspace, changed, failed } = options;
  const at = beginsWith(begun);
  const reads = async (
    follows: Promise<ListAhead | undefined>,
    how: TurnHow,
  ): Promise<LookEnd | Asked | undefined> => {
    for (;;) {
      const kept = at.known ? undefined : await readsPage(options, search, at, how);
      changed();
      if (kept !== undefined && "over" in kept)
        return kept.over === "noList"
          ? failedBy("noList")
          : endOf(kept.over, { rest: walks, stage: "reading" });
      const { stop } = how;
      const next = await comesNext(options, search, at, { kept, ahead: await follows, stop });
      if (stop.aborted) return { stage: "stopped" };
      const wasKnown = at.known;
      at.known = false;
      if (!("ends" in next)) {
        at.now = next;
        at.later = true;
        changed();
      } else if (!wasKnown || next.ends !== "end") {
        // The person's use of the page is why it ended, whatever stood there.
        at.ends = at.left ?? endedBy(at, next.ends);
        await workspace(endRead(search, at.ends));
        changed();
        return undefined;
      }
      // With no way on, a turn reads the page after all, as the person may have shown more there.
    }
  };
  // One hold from the first page on, which a question about the provider does not end.
  let held: Promise<ListAhead | undefined> | undefined;
  const ends = async () => (await held)?.end();
  const lets = () => void ends().catch(failed);
  const walks: Rest = async (how) => {
    held ??= begun.follow(at.now.address);
    let over: LookEnd | Asked | undefined;
    try {
      over = await reads(tellsLeft(options, search, { follows: held, at }), how);
    } catch (error) {
      await ends();
      throw error;
    }
    if (over !== undefined && "ask" in over) return { ...over, lets };
    await ends();
    if (over?.problem === "noList" && begun.again !== undefined) await begun.again.noList();
    else if (over !== undefined) return over;
    const ended = await judges(how);
    // A look again counts the new jobs of all its pages itself.
    return ended.stage === "done" && begun.again === undefined && foundNothing(at)
      ? { stage: "done", problem: "nothingNew" }
      : ended;
  };
  return walks;
}
