// Looking again at every list a search was read from, one after another, on one press of the person's
// (ARCHITECTURE §6.6). Each page opens anew, is read until it shows jobs from before, and makes way
// for the next one. The new jobs are compared once, at the end.
import { allAddresses } from "@applycalm/core/found-jobs";
import { JOBS_MAX } from "@applycalm/core/job-groups";
import { beginRead, endLook, lookOf } from "@applycalm/core/job-looks";
import { nextAgain, noteTrouble, pagesAgain } from "@applycalm/core/look-again";
import { asksSignIn, type PageTrouble } from "@applycalm/core/look-pages";
import type { LookHere, LookStarted } from "../shared/find-jobs.ts";
import type { FindFlowOptions } from "./find-flow.ts";
import { followsFrom, type HereRead, type PageHere, readHere, refused } from "./find-here.ts";
import type { listedPages } from "./find-listed.ts";
import type { ListBehind, NotOpened } from "./find-open.ts";
import { readsList } from "./find-reads.ts";
import type { signIns } from "./find-sign-in.ts";
import type { Rest } from "./find-steps.ts";
import { watched } from "./find-watch.ts";

/** A page to look at again. */
interface PageAgain {
  readonly id: number;
  readonly address: string;
}

/** The pages of one press. */
interface Round {
  readonly search: number;
  /** Which of them comes next, from 1 on, and how many there are. */
  readonly at: number;
  readonly of: number;
  /** Whether it is the first one read, whose new jobs count from none. */
  readonly begins: boolean;
  /** Those left after it. */
  readonly rest: readonly PageAgain[];
  /** The tab opened for the page before it, which goes as the next one opens. */
  readonly last?: Pick<ListBehind, "tab" | "closes"> | undefined;
  /** Every address the jobs of the search were met at before the press. */
  readonly before: ReadonlySet<string>;
}

/** The pages a press looks at: the one whose card it answers first, and none it said no to. */
async function toLookAt(
  { workspace }: Pick<FindFlowOptions, "workspace">,
  { search, page, skip }: LookHere,
): Promise<readonly PageAgain[]> {
  const id = Number(search);
  for (const no of skip) await workspace(noteTrouble(id, Number(no), "needsYes"));
  const pages = (await workspace(pagesAgain(id))).filter((each) => !skip.includes(String(each.id)));
  const first = pages.filter((each) => String(each.id) === page);
  return [...first, ...pages.filter((each) => !first.includes(each))];
}

/** What to note of a page that was not read, or nothing where the press itself ended. */
const TROUBLE = {
  noPage: "unreadable",
  otherPage: "unreadable",
  private: "private",
  agentAtWork: "unreadable",
  unreadable: "unreadable",
  noTab: "noTab",
  notOpened: "notOpened",
  noWords: "unreadable",
  agentChanged: "unreadable",
  signIn: undefined,
  away: undefined,
  cancelled: undefined,
} as const;

type Unread =
  | Exclude<PageHere, { readonly kind: "read" }>
  | { readonly kind: "refused"; readonly why: NotOpened };

/** Notes on the row of page `id` why it was not read, so the person can see to it. */
async function notesUnread(
  { workspace, changed }: Pick<FindFlowOptions, "workspace" | "changed">,
  search: number,
  { id, came }: { readonly id: number; readonly came: Unread },
): Promise<void> {
  if (came.kind === "signIn") await workspace(asksSignIn(search, id));
  else {
    const trouble: PageTrouble | undefined = came.kind === "ask" ? "needsYes" : TROUBLE[came.why];
    if (trouble !== undefined) await workspace(noteTrouble(search, id, trouble));
  }
  changed();
}

/** Whether the pages left are not looked at: the person has the browser, or the press its jobs. */
const isOver = async ({ workspace }: Pick<FindFlowOptions, "workspace">, search: number) => {
  const { found, goesOn } = await workspace(lookOf(search));
  return found >= JOBS_MAX || goesOn === "taken" || goesOn === "away";
};

/** Compares the new jobs, and says when no page had one. */
const finishes =
  ({ workspace }: Pick<FindFlowOptions, "workspace">, search: number, judges: Rest): Rest =>
  async (how) => {
    await workspace(endLook(search, { stage: "judging" }));
    const ended = await judges(how);
    if (ended.stage !== "done") return ended;
    const { found, goesOn } = await workspace(lookOf(search));
    const isWhole = goesOn === null || goesOn === "seen" || goesOn === "end";
    return found === 0 && isWhole ? { stage: "done", problem: "nothingNew" } : ended;
  };

/** Opens the page `next` in a tab of its own, in place of the last one's, and reads what it shows. */
async function opensNext(
  options: FindFlowOptions,
  { search, last }: Pick<Round, "search" | "last">,
  { next, stop }: { readonly next: PageAgain; readonly stop: AbortSignal },
): Promise<{ readonly came: HereRead | Unread | "stopped"; readonly opened?: ListBehind }> {
  const { workspace, openBehind, failed } = options;
  const { profile } = await workspace(lookOf(search));
  const opened = await openBehind(next.address, profile, { stop, after: last?.tab });
  last?.closes().catch(failed);
  if (typeof opened === "string")
    return { came: stop.aborted ? "stopped" : { kind: "refused", why: opened } };
  const { hold, page } = opened;
  try {
    if (stop.aborted) return { came: "stopped" };
    const row = { search: String(search), page: String(next.id) };
    const ask = { ...row, wishes: [], agreed: null, more: false, again: true, skip: [] };
    const came = await readHere({ ...options, page: () => page }, ask, { hold, stop });
    if (!stop.aborted) return { came, opened };
    if (came.kind === "read") came.watch.end();
    return { came: "stopped" };
  } finally {
    hold.end();
  }
}

/** The steps of a look again: what it gives reads the page that is open, and then opens the rest. */
function looksAgain(options: FindFlowOptions, judges: Rest) {
  const { workspace, changed } = options;
  /** Reads the list of the page `id`, and goes on with the next one. */
  const reads = async (round: Round, id: number, { page, read, watch }: HereRead) => {
    const { search, at, of, begins, before } = round;
    const { address, title } = read;
    const again = { at, of, begins };
    await workspace(beginRead(search, { address, title, profile: page.profile, row: id, again }));
    changed();
    const { found } = await workspace(lookOf(search));
    const noList = () => workspace(noteTrouble(search, id, "noList"));
    const follow = followsFrom(options, page.stays(watch));
    const list = { read, later: false, known: false, follow };
    const known = { before, fresh: found, noList };
    const next = goesOn({ ...round, at: at + 1, begins: false });
    return readsList(options, search, { ...list, again: known }, next);
  };
  const goesOn =
    ({ rest: [next, ...rest], ...round }: Round): Rest =>
    async (how) => {
      const { search, at, last } = round;
      if (next === undefined || (await isOver(options, search)))
        return finishes(options, search, judges)(how);
      await workspace(nextAgain(search, at));
      changed();
      const { came, opened } = await opensNext(options, { search, last }, { next, stop: how.stop });
      if (came === "stopped") return { stage: "stopped" };
      const now = { ...round, rest, last: opened };
      if (came.kind === "read") return (await reads(now, next.id, came))(how);
      await notesUnread(options, search, { id: next.id, came });
      return goesOn({ ...now, at: at + 1 })(how);
    };
  return reads;
}

interface AgainOptions {
  readonly options: FindFlowOptions;
  readonly listed: ReturnType<typeof listedPages>;
  readonly passwords: ReturnType<typeof signIns>;
  readonly judges: Rest;
}

/**
 * Opens the first list of the search that can be read, and gives what is left to do from there on.
 * Where a site needs the person's yes, that is its card, as for any other press.
 */
export async function beginsAgain(
  { options, listed, passwords, judges }: AgainOptions,
  ask: LookHere,
  stop: AbortSignal,
): Promise<LookStarted | { readonly kind: "begins"; readonly rest: Rest }> {
  const { workspace } = options;
  const search = Number(ask.search);
  const before = allAddresses((await workspace(lookOf(search))).jobs);
  const pages = await toLookAt(options, ask);
  let unread: LookStarted = refused("cancelled");
  for (const [at, { id }] of pages.entries()) {
    const one = { ...ask, page: String(id) };
    const page = await listed.reads(one, stop, (opened) => readHere(options, one, opened));
    if (page.kind === "ask") return { ...page, page: one.page };
    if (page.kind === "read") {
      // Its tab stays, and the next list comes on show in its place.
      const last = { tab: page.page.tabId, closes: () => Promise.resolve() };
      const round = { search, at: at + 1, of: pages.length, begins: true, before, last };
      const reads = looksAgain(options, judges);
      const rest = pages.slice(at + 1);
      const begins = () => reads({ ...round, rest }, id, page);
      return { kind: "begins", rest: await watched(page.watch, begins) };
    }
    unread = refused(page.kind === "signIn" ? "signIn" : page.why);
    if (page.kind === "signIn") await passwords.notes(one, page.page);
    else if (page.why === "away" || page.why === "cancelled") return unread;
    else await notesUnread(options, search, { id, came: page });
  }
  return unread;
}
