// Looking again at every list a search was read from, one after another, on one press of the person's
// (ARCHITECTURE §6.6). Each page opens anew, is read until it shows jobs from before, and makes way
// for the next one. The new jobs are compared once, at the end.
import { keptOff } from "@applycalm/browser-engine/guard/managed";
import { addressesBy } from "@applycalm/core/found-jobs";
import { JOBS_MAX } from "@applycalm/core/job-groups";
import { beginRead, endLook, lookOf } from "@applycalm/core/job-looks";
import {
  beforeOn,
  leavesAgain,
  nextAgain,
  noneRead,
  noteLed,
  noteTrouble,
  pagesAgain,
} from "@applycalm/core/look-again";
import type { PageTrouble } from "@applycalm/core/look-kinds";
import { siteAgreed } from "@applycalm/core/look-sites";
import type { Effect } from "effect";
import type { LookHere, LookStarted } from "../shared/find-jobs.ts";
import type { FindFlowOptions } from "./find-flow.ts";
import type { Joined } from "./find-followed.ts";
import { followsFrom, type HereRead, type PageHere, readHere, refused } from "./find-here.ts";
import type { PageHold } from "./find-hold.ts";
import type { listedPages } from "./find-listed.ts";
import type { Left, ListBehind, ListIn, NotOpened } from "./find-open.ts";
import type { OpenPage } from "./find-page.ts";
import { readsList } from "./find-reads.ts";
import { leadsToSignIn, type signIns } from "./find-sign-in.ts";
import type { Rest } from "./find-steps.ts";
import { watched } from "./find-watch.ts";

type Look = Effect.Success<ReturnType<typeof lookOf>>;
/** A page to look at again. */
type PageAgain = Look["pages"][number];

/** The pages of one press. */
interface Round {
  readonly search: number;
  /** Which of them is read, from 1 on, and how many there are. */
  readonly at: number;
  readonly of: number;
  /** When the person pressed. */
  readonly from: string;
  /** Whether it is the first one read, whose new jobs count from none. */
  readonly begins: boolean;
  /** How many new jobs the look had before this press, as one page of it is read alone. */
  readonly counted: number;
  /** Those left after it. */
  readonly rest: readonly PageAgain[];
  /** The tab opened for the page before it, which goes as the next one opens. */
  readonly last: LastTab;
}

/** With no `took`, nobody can tell a move of the person's there from one of the page's own. */
interface LastTab extends Pick<ListBehind, "tab" | "closes"> {
  /** How the person took it, if they did. */
  readonly took: (() => Left | undefined) | undefined;
  /** Whether it stays as the next page opens, as the first one does. */
  readonly stays: boolean;
}

/** What to note of a page that was not read, or nothing where the press itself ended. */
const TROUBLE = {
  noPage: "unreadable",
  otherPage: "unreadable",
  private: "private",
  keptOff: "keptOff",
  agentAtWork: "unreadable",
  unreadable: "unreadable",
  noTab: "noTab",
  notOpened: "notOpened",
  noWords: "unreadable",
  agentChanged: "unreadable",
  nothingNew: undefined,
  signIn: undefined,
  away: undefined,
  cancelled: undefined,
} as const;

type Unread =
  | Exclude<PageHere, { readonly kind: "read" }>
  | { readonly kind: "refused"; readonly why: NotOpened };

/** Notes on the row of page `id` why it was not read, so the person can see to it. */
async function notesUnread(
  { options: { workspace, changed }, passwords }: Pick<AgainOptions, "options" | "passwords">,
  search: number,
  { id, came }: { readonly id: number; readonly came: Unread },
): Promise<void> {
  // The tab it asks in is that page's, once the person has signed in there.
  if (came.kind === "signIn")
    return passwords.notes({ search: String(search), page: String(id) }, came.page);
  if (came.kind === "ask") await workspace(noteLed(search, id, came.address));
  const trouble: PageTrouble | undefined = came.kind === "ask" ? "needsYes" : TROUBLE[came.why];
  if (trouble !== undefined) await workspace(noteTrouble(search, id, trouble));
  changed();
}

/** What a page is that `hold` has the tab of, once it went on by itself to another address. */
async function wentOn(page: OpenPage, hold: Pick<PageHold, "stands">, stop: AbortSignal) {
  if (hold.stands() && keptOff(page.address)) return refused("keptOff");
  if (await leadsToSignIn(page, { hold, stop })) return { kind: "signIn", page } as const;
  if (stop.aborted) return refused("cancelled");
  return refused(hold.stands() ? "unreadable" : "away");
}

type Workspace = Pick<FindFlowOptions, "workspace">;

const lastOf = ({ left, ...tab }: ListBehind): LastTab => ({
  ...tab,
  took: left,
  stays: false,
});

/** How the person took the list read last, if they did. A page may also go on by itself. */
function tookLast({ goesOn }: Look, { took }: LastTab): Left | undefined {
  if (goesOn === "taken" || (goesOn === "away" && took === undefined)) return goesOn;
  return took?.();
}

/** Whether the look read a page, and each it read down to jobs from before or to its end. */
function isWhole({ pages, againOf }: Look): boolean {
  const met = pages.filter(({ inLook }) => inLook);
  const read = met.filter(({ signIn, trouble }) => !signIn && trouble === null);
  const whole = read.every(({ goesOn }) => goesOn === "seen" || goesOn === "end");
  return whole && read.length > 0 && met.length >= (againOf ?? 0);
}

/** Compares the new jobs, and says when no page had one. */
const finishes =
  ({ workspace }: Workspace, search: number, judges: Rest): Rest =>
  async (how) => {
    await workspace(endLook(search, { stage: "judging" }));
    const ended = await judges(how);
    if (ended.stage !== "done") return ended;
    const look = await workspace(lookOf(search));
    return look.found === 0 && isWhole(look) ? { stage: "done", problem: "nothingNew" } : ended;
  };

const siteOf = (address: string): string => URL.parse(address)?.host ?? "";

/**
 * Where a look opens a page of the search, and the site that needs the person's yes. A listed address
 * may lead to another site, which the yes was for, so that one opens and no other.
 */
export function opensAt({ address, ledTo }: Pick<PageAgain, "address" | "ledTo">) {
  const led = ledTo ?? address;
  const to = siteOf(led) === siteOf(address) ? address : led;
  return { to, site: siteOf(to) };
}

/** What came of the next page: its list in the tab it opened in, or why there is none. */
type Next =
  | { readonly read: HereRead; readonly opened: ListBehind }
  | { readonly came: Unread; readonly opened?: ListBehind }
  | { readonly took: Left }
  | "stopped";

/** Opens the page `next` in a tab of its own, in place of the last one's, and reads what it shows. */
async function opensNext(
  options: FindFlowOptions,
  { search, last }: Pick<Round, "search" | "last">,
  { next, stop }: { readonly next: PageAgain; readonly stop: AbortSignal },
): Promise<Next> {
  const { workspace, openBehind, failed } = options;
  // With no yes for it, a site does not see the person come, with their sign-in there.
  const { to, site } = opensAt(next);
  if (keptOff(to)) return { came: refused("keptOff") };
  if (!(await workspace(siteAgreed(site)))) {
    return { came: { kind: "ask", site, title: next.title, address: to } };
  }
  const profile = next.profile ?? (await workspace(lookOf(search))).profile;
  const opened = await openBehind(to, profile, { stop, after: last.tab });
  if (typeof opened === "string")
    return stop.aborted ? "stopped" : { came: { kind: "refused", why: opened } };
  if (!("hold" in opened)) return { took: opened.left };
  const before = last.took?.();
  if (before !== undefined) {
    opened.hold.end();
    await opened.closes();
    return { took: before };
  }
  if (!last.stays) last.closes().catch(failed);
  const { hold, page } = opened;
  const row = { search: String(search), page: String(next.id) };
  const ask = { ...row, wishes: [], agreed: null, more: false, again: true, skip: [] };
  try {
    const reads = () => readHere({ ...options, page: () => page }, ask, { hold, stop });
    const read = hold.stands() ? await reads() : refused("away");
    const isGone = read.kind === "refused" && read.why === "away";
    const stays = { stands: () => opened.left() === undefined };
    const came = isGone ? await wentOn(page, stays, stop) : read;
    const left = opened.left();
    if (came.kind === "read" && !stop.aborted && left === undefined) return { read: came, opened };
    if (came.kind === "read") came.watch.end();
    if (stop.aborted) {
      await opened.closes();
      return "stopped";
    }
    if (left !== undefined || came.kind === "read") return { took: left ?? "away" };
    return { came, opened };
  } finally {
    hold.end();
  }
}

/** The pages of `rest` the search still has, as the person may take one off while a look waits. */
const stillIn = ({ pages }: Look, rest: readonly PageAgain[]): readonly PageAgain[] =>
  rest.filter(({ id }) => pages.some((page) => page.id === id));

/** `rest`, after which a Stop closes the `tab` the look opened, unless the person used it. */
const closesAtStop =
  (tab: LastTab, rest: Rest, failed: FindFlowOptions["failed"]): Rest =>
  async (how) => {
    const ended = await rest(how);
    if ("ask" in ended) return { ...ended, rest: closesAtStop(tab, ended.rest, failed) };
    if (ended.stage === "stopped") tab.closes().catch(failed);
    return ended;
  };

/** The steps of a look again: what it gives reads the page that is open, and then opens the rest. */
function looksAgain({ options, passwords, judges, asks }: Omit<AgainOptions, "listed" | "joins">) {
  const { workspace, changed, failed } = options;
  /** Reads the list of the page `id`, and goes on with the next one. */
  const reads = async (round: Round, id: number, { page, read, watch }: HereRead) => {
    const { search, at, of, from, begins, counted } = round;
    const before = await workspace(beforeOn(search, id, from));
    const had = await workspace(addressesBy(search, null));
    const { address, title } = read;
    const again = { at, of, from, begins };
    await workspace(beginRead(search, { address, title, profile: page.profile, row: id, again }));
    changed();
    const { found } = await workspace(lookOf(search));
    const noList = () => workspace(noteTrouble(search, id, "noList"));
    const follow = followsFrom(options, page.stays(watch));
    const list = { read, later: false, known: false, follow };
    const known = { before, had, fresh: found - counted, asks, noList };
    const next = goesOn({ ...round, begins: false });
    const rest = readsList(options, search, { ...list, again: known }, next);
    return closesAtStop(round.last, rest, failed);
  };
  const goesOn =
    (round: Round): Rest =>
    async (how) => {
      const { search, last, counted } = round;
      const look = await workspace(lookOf(search));
      const [next, ...rest] = stillIn(look, round.rest);
      const end = finishes(options, search, judges);
      if (next === undefined || look.found - counted >= JOBS_MAX) return end(how);
      const leaves = async (took: Left) => {
        await workspace(leavesAgain(search, took));
        changed();
        return end(how);
      };
      const took = tookLast(look, last);
      if (took !== undefined) return leaves(took);
      const at = look.pages.filter(({ inLook }) => inLook).length + 1;
      await workspace(nextAgain(search, at));
      changed();
      const came = await opensNext(options, { search, last }, { next, stop: how.stop });
      if (came === "stopped") return { stage: "stopped" };
      if ("took" in came) return leaves(came.took);
      const now = {
        ...round,
        at,
        of: look.againOf ?? round.of,
        rest,
        last: came.opened ? lastOf(came.opened) : last,
      };
      if ("read" in came) {
        const { read } = came;
        return (await watched(read.watch, () => reads(now, next.id, read)))(how);
      }
      await notesUnread({ options, passwords }, search, { id: next.id, came: came.came });
      return goesOn(now)(how);
    };
  return reads;
}

/**
 * The page `ask` names, where the search's last look again could not read it. Its reading goes on
 * with that look.
 */
export const missedPage = ({ pages, againFrom }: Look, { page, more }: LookHere) =>
  againFrom === null || more
    ? undefined
    : pages.find(
        ({ id, inLook, signIn, trouble }) =>
          String(id) === page && inLook && (signIn || trouble !== null),
      );

/** The pages a press looks at, and how they are counted. */
interface ToLookAt extends Pick<Round, "of" | "from" | "begins" | "counted"> {
  readonly pages: readonly PageAgain[];
  /** Which one the first of them is. */
  readonly first: number;
}

/** Every page of the search: the one whose card `ask` answers first, and none it said no to. */
async function toLookAt(
  { workspace, changed }: Pick<FindFlowOptions, "workspace" | "changed">,
  look: Look,
  ask: LookHere,
): Promise<ToLookAt> {
  const { againAt, againOf, againFrom, found, id } = look;
  const alone = ask.again ? undefined : missedPage(look, ask);
  if (alone !== undefined && againFrom !== null) {
    const count = { of: againOf ?? 1, first: againAt ?? 1, from: againFrom, counted: found };
    return { pages: [alone], begins: false, ...count };
  }
  const from = new Date().toISOString();
  for (const no of ask.skip) await workspace(noteTrouble(id, Number(no), "needsYes"));
  if (ask.skip.length > 0) changed();
  const all = await workspace(pagesAgain(id));
  const left = all.filter((each) => !ask.skip.includes(String(each.id)));
  const named = left.filter((each) => String(each.id) === ask.page);
  const pages = [...named, ...left.filter((each) => !named.includes(each))];
  const first = all.length - left.length + 1;
  return { pages, of: all.length, first, from, begins: true, counted: 0 };
}

interface AgainOptions extends Joined {
  readonly options: FindFlowOptions;
  readonly listed: ReturnType<typeof listedPages>;
  readonly passwords: ReturnType<typeof signIns>;
}

/** Opens the page `ask` names and reads it, and gives the tab it is in where that tells its use. */
async function opensFirst(
  { options, listed }: Pick<AgainOptions, "options" | "listed">,
  ask: LookHere,
  stop: AbortSignal,
) {
  const on: { list?: ListIn | undefined } = {};
  const read = await listed.reads(ask, stop, (opened) => {
    const list = opened?.hold.list;
    // They may have used the page before they said yes for it, as to close its question on cookies.
    const isTheirs = ask.agreed !== null && list?.left() !== undefined;
    on.list = isTheirs ? undefined : list;
    return readHere(options, ask, opened);
  });
  // Also for a card nobody says yes to, after which the list names its site.
  if (read.kind === "ask")
    await options.workspace(noteLed(Number(ask.search), Number(ask.page), read.address));
  const { list } = on;
  const page = options.page();
  const isGone = read.kind === "refused" && read.why === "away";
  if (!isGone || list === undefined || page?.tabId !== list.tab) return { page: read, list };
  const stands = () => list.left() === undefined && options.page()?.tabId === list.tab;
  return { page: await wentOn(page, { stands }, stop), list };
}

/**
 * Opens the first list of the search that can be read, and gives what is left to do from there on.
 * Where a site needs the person's yes, that is its card, as for any other press.
 */
export async function beginsAgain(
  { listed, ...parts }: AgainOptions,
  ask: LookHere,
  stop: AbortSignal,
): Promise<LookStarted | { readonly kind: "begins"; readonly rest: Rest }> {
  const { options, joins, judges } = parts;
  const { workspace, changed } = options;
  const search = Number(ask.search);
  const { pages, first, ...round } = await toLookAt(options, await workspace(lookOf(search)), ask);
  /** Ends the pages with none read, after which the jobs of followed employers are still compared. */
  const endsUnread = async (took?: Left) => {
    if (round.begins) await workspace(noneRead(search, { ...round, joins }));
    if (took !== undefined) await workspace(leavesAgain(search, took));
    // After a Stop they go on waiting.
    if (joins && !stop.aborted)
      return { kind: "begins", rest: finishes(options, search, judges) } as const;
    changed();
    return { kind: "looking", search: String(search) } as const;
  };
  let unread: LookStarted = refused("cancelled");
  for (const [at, next] of pages.entries()) {
    const { id } = next;
    // The page is opened for the AI to read, so its site is not even asked for it.
    if (keptOff(opensAt(next).to)) {
      unread = refused("keptOff");
      await notesUnread(parts, search, { id, came: unread });
      continue;
    }
    // Their yes is for the page of its card, and says nothing of the next one.
    const agreed = ask.page === String(id) ? ask.agreed : null;
    const one = { ...ask, page: String(id), again: true, agreed };
    const { page, list } = await opensFirst({ options, listed }, one, stop);
    if (page.kind === "ask") return { ...page, page: one.page };
    const took = page.kind === "read" ? list?.left() : undefined;
    if (page.kind === "read" && took !== undefined) {
      // They used it while it opened, so nothing of it goes to the AI.
      page.watch.end();
      return endsUnread(took);
    }
    if (page.kind === "read") {
      // Its tab stays, and the next list comes on show in its place.
      const closes = list?.closes ?? (() => Promise.resolve());
      const last = { tab: page.page.tabId, took: list?.left, stays: true, closes };
      const rest = pages.slice(at + 1);
      const reads = looksAgain(parts);
      const begins = () => reads({ ...round, search, at: first + at, last, rest }, id, page);
      return { kind: "begins", rest: await watched(page.watch, begins) };
    }
    unread = refused(page.kind === "signIn" ? "signIn" : page.why);
    // A Stop closes its tab, as nobody used it, and one the person went away from stays.
    if (page.kind === "refused" && page.why === "cancelled") await list?.closes();
    if (page.kind === "refused" && page.why === "cancelled") return unread;
    if (page.kind === "refused" && page.why === "away") return joins ? endsUnread("away") : unread;
    await notesUnread(parts, search, { id, came: page });
    const left = list?.left();
    // On the last page nothing is left out by it.
    if (round.begins && left !== undefined && at + 1 < pages.length) return endsUnread(left);
  }
  if ((pages.length === 0 && !joins) || !round.begins) return unread;
  // The list says why of each, with what the person can do.
  return endsUnread();
}
