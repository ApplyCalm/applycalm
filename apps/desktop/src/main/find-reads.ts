// The reading of a list, page after page (ARCHITECTURE §6.6): a turn reads what the page shows, the
// app shows more of it, and so on until the look has its jobs or something ends it. The jobs are
// judged once, after that.
import { JOBS_MAX } from "@applycalm/core/job-groups";
import { keepRead, type LookEnd, lookOf } from "@applycalm/core/job-looks";
import { endRead, leftList, nextPage } from "@applycalm/core/look-more";
import type { AgentTurnOptions } from "./cv-import-flow.ts";
import type { ListAhead, ListNext } from "./find-more.ts";
import type { ListRead } from "./find-page.ts";
import { type Asked, endOf, failedBy, type Rest } from "./find-steps.ts";
import { readingTurn, type TurnHow } from "./find-turns.ts";
import type { Workspace } from "./workspace.ts";

// A site may show page after page of jobs the list has from before, and each takes a turn.
const KNOWN_MAX = 5;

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
  /** Follows the list at `address` in its tab, or nothing when it stands in none of its own. */
  readonly follow: (address: string, stop: AbortSignal) => Promise<ListAhead | undefined>;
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
  presses: number;
  /** How many pages with nothing but jobs from before the press it passed. */
  passed: number;
  /** The jobs the look had as the person pressed. */
  before: ReadonlySet<string> | undefined;
  readonly seen: Set<string>;
}

/** What one turn made of a page. */
interface Kept {
  /** How many of its jobs were new to the look. */
  readonly fresh: number;
  /** How many jobs of the page the look has not. */
  readonly left: number;
  /** Whether the agent gave all it may, which is a press's share. */
  readonly full: boolean;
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
  const had = addressesOf(look.jobs);
  at.before ??= had;
  const isNew = [...addressesOf(found.jobs)].filter((address) => !had.has(address));
  const taken = new Set(isNew.slice(0, JOBS_MAX - at.fresh));
  const jobs = found.jobs.filter(({ address }) => had.has(address) || taken.has(address));
  const { read: onPage, left } = page.standing(had.union(taken));
  // An agent that gave fewer than it may left the other links out, as they are no jobs.
  const leftOnPage = full || page.cut ? left : isNew.length - taken.size;
  at.fresh += taken.size;
  const none = jobs.length === 0 && !page.had && at.came === "as it was";
  const readsOn = !none && !HAS_ITS_JOBS(at, { full });
  // Also with none to list, as the page may have jobs with no link of their own.
  await workspace(
    keepRead(search, { ...found, jobs, onPage, leftOnPage, later: at.later, readsOn }),
  );
  return none ? { over: "noList" } : { fresh: taken.size, left: leftOnPage, full };
}

/** Shows more of the list `at` stands on, or says why the reading ends there. */
async function showsMore(
  { workspace }: ReadsOptions,
  search: number,
  at: Stand,
  ahead: ListAhead | undefined,
): Promise<ListNext> {
  if (ahead === undefined) return { ends: "byHand" };
  const had = addressesOf((await workspace(lookOf(search))).jobs);
  const next = await ahead.next({ had, most: JOBS_MAX - at.presses });
  at.presses += 1;
  if ("ends" in next) return next;
  at.came = "more of it";
  if (next.address === at.now.address) return next;
  // The list goes round in a circle.
  if (at.seen.has(next.address)) return { ends: "end" };
  at.came = "next page";
  at.seen.add(next.address);
  await workspace(nextPage(search, next));
  return next;
}

/** Whether what a press showed brought nothing, so the list is taken to end there. */
function bringsNothing(at: Stand, { fresh }: Kept): boolean {
  if (at.came === "as it was" || fresh > 0) return false;
  at.passed += 1;
  const fromBefore = at.now.page.standing(at.before ?? new Set()).read > 0;
  return at.came !== "next page" || !fromBefore || at.passed > KNOWN_MAX;
}

/** What comes after the page `at` stands on, of which a turn `kept` what it found. */
async function comesNext(
  options: ReadsOptions,
  search: number,
  at: Stand,
  { kept, ahead }: { readonly kept: Kept | undefined; readonly ahead: ListAhead | undefined },
): Promise<ListNext> {
  if (kept !== undefined) {
    if (HAS_ITS_JOBS(at, kept))
      return { ends: kept.left > 0 ? "more" : ((await ahead?.after()) ?? "more") };
    if (bringsNothing(at, kept)) return { ends: "end" };
    // The agent was given the first part of a long page alone.
    if (at.now.page.cut && kept.left > 0 && kept.fresh > 0) {
      const had = addressesOf((await options.workspace(lookOf(search))).jobs);
      return ahead === undefined ? { ends: "more" } : ahead.again({ had });
    }
  }
  return showsMore(options, search, at, ahead);
}

/** Has the person hear at once that the list was left, though the AI may still sort a part of it. */
async function tellsLeft(
  { workspace, changed, failed }: ReadsOptions,
  search: number,
  follows: Promise<ListAhead | undefined>,
): Promise<ListAhead | undefined> {
  const ahead = await follows;
  ahead?.onLeft((why) => {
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
  const { workspace, changed } = options;
  const at: Stand = {
    now: begun.read,
    came: "as it was",
    later: begun.later,
    known: begun.known,
    fresh: 0,
    presses: 0,
    passed: 0,
    before: undefined,
    seen: new Set([begun.read.address]),
  };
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
      const next = await comesNext(options, search, at, { kept, ahead: await follows });
      if (how.stop.aborted) return { stage: "stopped" };
      const wasKnown = at.known;
      at.known = false;
      if (!("ends" in next)) {
        at.now = next;
        at.later = true;
      } else if (!wasKnown || next.ends !== "end") {
        await workspace(endRead(search, next.ends));
        changed();
        return undefined;
      }
      // With no way on, a turn reads the page after all, as the person may have shown more there.
    }
  };
  const walks: Rest = async (how) => {
    const follows = tellsLeft(options, search, begun.follow(at.now.address, how.stop));
    try {
      const over = await reads(follows, how);
      if (over !== undefined) return over;
    } finally {
      (await follows)?.end();
    }
    const ended = await judges(how);
    return at.fresh > 0 || ended.stage !== "done"
      ? ended
      : { stage: "done", problem: "nothingNew" };
  };
  return walks;
}
