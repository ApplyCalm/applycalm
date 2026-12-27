// A look for jobs on the page the person has open (ARCHITECTURE §6.6): their press, the site's
// card, the turn that reads the page and the one that judges its jobs, and before them the web
// search that finds such pages. One runs at a time.
import { JOBS_MAX } from "@applycalm/core/job-groups";
import {
  addLook,
  addWish,
  agreeToSite,
  ASKS,
  beginJudge,
  beginRead,
  endLook,
  forgetAsked,
  keepJudged,
  keepRead,
  type LookEnd,
  lookOf,
  siteAgreed,
  stopLeftLooks,
  toJudge,
} from "@applycalm/core/job-looks";
import { beginSearch, keepPages } from "@applycalm/core/look-pages";
import { listSearches, removeSearch, renameSearch, SearchNotFound } from "@applycalm/core/searches";
import { Effect } from "effect";
import {
  type AddWish,
  type Look,
  type LookHere,
  type LookProblem,
  type LookRefused,
  type LookStarted,
  type PageRowId,
  type SearchWeb,
  WISHES_MAX,
} from "../shared/find-jobs.ts";
import { nameWithSite, searchNameOf, searchNumber } from "../shared/searches.ts";
import { linkOnly } from "../shared/shown-agent.ts";
import {
  type AgentTurnOptions,
  currentQuestion,
  keepYes,
  type PendingProvider,
} from "./cv-import-flow.ts";
import { providerLabel, type Unfound } from "./cv-import-run.ts";
import { listedPages, type Opened, type OpensListed } from "./find-listed.ts";
import { readDrawn } from "./find-open.ts";
import { onePage, type OpenPage, type PageRead, refusalOf } from "./find-page.ts";
import { searchingTurn } from "./find-pages.ts";
import { leadsToSignIn, signIns } from "./find-sign-in.ts";
import { nowOf } from "./find-view.ts";
import {
  cvsToJudge,
  judgingTurn,
  profileToJudge,
  readingTurn,
  type TurnHow,
} from "./find-turns.ts";
import { looksFor, toSearch } from "./find-words.ts";
import { isEnd, type LookTold } from "./look-notice.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { type Agreed, shownAgent } from "./run-agent.ts";
import { stillShown } from "./stand-in.ts";

export interface FindFlowOptions extends AgentTurnOptions, OpensListed {
  /** The page on show, or none. */
  readonly page: () => OpenPage | undefined;
  readonly online: () => boolean;
  /** Tells the page that a look changed. */
  readonly changed: () => void;
  /** Tells the person how a look ended, unless they stopped it. */
  readonly told: (told: LookTold) => void;
  readonly failed: (error: unknown) => void;
}

export interface FindFlow {
  /** The person has the web searched for pages with what they look for. */
  readonly search: (ask: SearchWeb) => Promise<LookStarted>;
  /** The person pressed Find jobs here, or Read its jobs on a listed page. */
  readonly here: (ask: LookHere) => Promise<LookStarted>;
  /** Judges the jobs of a look that nobody judged yet. */
  readonly judge: (search: string) => Promise<LookStarted>;
  /** Adds something to look for, and judges every job of the list again. */
  readonly addWish: (add: AddWish) => Promise<LookStarted>;
  /** The provider the look of `search` waits for a yes to, as the person reads it. */
  readonly asks: (search: number) => Look["provider"];
  /** The person says yes to that provider, and the look goes on where it stood. */
  readonly confirm: (search: string) => Promise<LookStarted>;
  /** Ends the look of `search`, and answers once it has ended. */
  readonly stop: (search: string) => Promise<void>;
  /** Removes `search`, once what is at work on it has ended. */
  readonly remove: (search: string) => Promise<void>;
  /** Whether the listed page whose card waits is still the one on show. */
  readonly holds: (page: PageRowId) => boolean;
  /** Counts each look the app left at work when it closed as stopped. */
  readonly start: () => Promise<void>;
  /** Ends once no look is at work. */
  readonly settled: () => Promise<unknown>;
  readonly quit: () => Promise<void>;
}

/** What is left to do of a look, run once more with the provider the person says yes to. */
type Rest = (how: TurnHow) => Promise<LookEnd | Asked>;
interface Asked {
  readonly ask: PendingProvider;
  readonly rest: Rest;
  /** What the look goes on with. */
  readonly stage: "searching" | "reading" | "judging";
}

type Ended = Exclude<Unfound, { readonly kind: "provider" }>;
type Turned<T> =
  | { readonly kind: "found"; readonly found: T }
  | Ended
  | { readonly kind: "provider"; readonly ask: PendingProvider };

const failedBy = (problem: LookProblem, resetsAt?: string): LookEnd => ({
  stage: "failed",
  problem,
  ...(resetsAt === undefined ? {} : { resetsAt }),
});

/** How a look ends at a turn that found nothing. */
function endOf(
  turned: Exclude<Turned<unknown>, { kind: "found" }>,
  goesOn: Omit<Asked, "ask">,
): LookEnd | Asked {
  if (turned.kind === "provider") return { ask: turned.ask, ...goesOn };
  if (turned.kind === "cancelled") return { stage: "stopped" };
  if (turned.kind === "nothing") return failedBy("noAnswer");
  return failedBy(turned.reason, turned.resetsAt);
}

/** The turns of the look of `search`, one after another. */
function stepsOf(options: FindFlowOptions, search: number) {
  const { workspace, changed } = options;
  /** Judges the jobs not `tried` yet, forty at a time, so one the agent leaves out ends nothing. */
  const judges =
    (tried: ReadonlySet<number>): Rest =>
    async (how) => {
      const [look, open] = await workspace(Effect.all([lookOf(search), toJudge(search)]));
      const jobs = open.filter(({ id }) => !tried.has(id)).slice(0, JOBS_MAX);
      if (jobs.length === 0) return { stage: "done" };
      const profile = await workspace(profileToJudge);
      if (profile === undefined) return failedBy("noProfile");
      const cvs = await workspace(cvsToJudge);
      const turned = await judgingTurn(options, { ...look, jobs, profile, cvs }, how);
      if (turned.kind !== "found") return endOf(turned, { rest: judges(tried), stage: "judging" });
      await workspace(keepJudged(search, turned.found));
      changed();
      return judges(new Set([...tried, ...jobs.map(({ id }) => id)]))(how);
    };
  const reads =
    (page: Exclude<PageRead, { readonly refused: unknown }>): Rest =>
    async (how) => {
      const look = await workspace(lookOf(search));
      const turned = await readingTurn(options, page, look, how);
      if (turned.kind !== "found") return endOf(turned, { rest: reads(page), stage: "reading" });
      const { full, ...found } = turned.found;
      const had = new Set(look.jobs.map(({ address }) => address));
      const now = new Set([...had, ...found.jobs.map(({ address }) => address)]);
      const { read: onPage, left } = page.page.standing(now);
      // An agent that gave fewer than it may left the other links out, as they are no jobs.
      const leftOnPage = full || page.page.cut ? left : 0;
      // Also with none to list, as the page may have jobs with no link of their own.
      await workspace(keepRead(search, { ...found, onPage, leftOnPage }));
      changed();
      if (found.jobs.length === 0 && !page.page.had) return failedBy("noList");
      const ended = await judges(new Set())(how);
      const isNew = found.jobs.some(({ address }) => !had.has(address));
      return isNew || ended.stage !== "done" ? ended : { stage: "done", problem: "nothingNew" };
    };
  const searches: Rest = async (how) => {
    if (linkOnly(shownAgent(options.agentOf(undefined)))) return failedBy("noSearch");
    if (!options.online()) return failedBy("offline");
    const { wishes } = await workspace(lookOf(search));
    const sought = wishes.filter(({ on }) => on).map(({ text }) => text);
    const turned = await searchingTurn(options, sought, how);
    if (turned.kind === "refused" && turned.reason !== "usageLimit" && !options.online())
      return failedBy("offline");
    if (turned.kind !== "found") return endOf(turned, { rest: searches, stage: "searching" });
    if ("none" in turned.found) return failedBy(turned.found.none);
    const fresh = await workspace(keepPages(search, turned.found.pages));
    return fresh === 0 ? failedBy("noPages") : { stage: "done" };
  };
  return { searches, reads, judges: judges(new Set()) };
}

/** What the person hears of a look that ended, and nothing of one they stopped. */
const newsOf = (search: number) =>
  Effect.map(lookOf(search), (look): LookTold | undefined => {
    const { name, stage, problem, found, compared } = look;
    const now = nowOf(look);
    if (!isEnd(now)) return undefined;
    if (stage === "stopped" && problem !== ASKS) return undefined;
    return { search, name, news: now, jobs: compared ?? found, pages: found };
  });

interface Work {
  readonly search: number;
  readonly stop: AbortController;
  readonly done: Promise<unknown>;
}

/** The look at work, and the one that waits for a yes to its provider. */
function works({ workspace, changed, told, failed }: FindFlowOptions) {
  let now: Work | undefined;
  let waits: (Asked & { readonly search: number }) | undefined;
  let closed = false;
  const ends = async (search: number, ended: LookEnd) => {
    await workspace(endLook(search, ended));
    const news = await workspace(newsOf(search));
    if (news !== undefined) told(news);
  };
  const run = async (search: number, rest: Rest, how: TurnHow) => {
    try {
      const ended = await rest(how);
      if ("ask" in ended) waits = { ...ended, search };
      await ends(search, "ask" in ended ? { stage: "stopped", problem: ASKS } : ended);
    } catch (error) {
      // The person removed the search while its page was read.
      if (error instanceof SearchNotFound) return;
      await ends(search, failedBy("stopped"));
      failed(error);
    }
  };
  return {
    busy: () => now?.search,
    closed: () => closed,
    waits: (search: number) => (waits?.search === search ? waits : undefined),
    begin: (search: number, rest: Rest, agreed: Agreed = {}) => {
      waits = undefined;
      const stop = new AbortController();
      if (closed) stop.abort();
      const done = run(search, rest, { ...agreed, stop: stop.signal }).finally(() => {
        now = undefined;
        changed();
      });
      now = { search, stop, done };
      void done.catch(failed);
      changed();
    },
    forget: async () => {
      waits = undefined;
      await workspace(forgetAsked);
      changed();
    },
    stop: async (search?: number) => {
      if (now === undefined || (search !== undefined && now.search !== search)) return;
      now.stop.abort();
      await now.done;
    },
    settled: async () => now?.done,
    close: () => {
      closed = true;
    },
  };
}

const refused = (why: LookRefused) => ({ kind: "refused", why }) as const;

/** The search a press reads into, or nothing for a new one or one the person removed meanwhile. */
const openLook = (search: number | null) =>
  search === null
    ? Effect.succeed(undefined)
    : Effect.catchTag(lookOf(search), "SearchNotFound", () => Effect.succeed(undefined));

/** Reads the page on show, once nothing speaks against it and the person said yes for its site. */
async function readHere(
  options: FindFlowOptions,
  { search, agreed, more }: LookHere,
  opened: Opened | undefined,
) {
  const { workspace, page: onShow, agentOf } = options;
  const page = onShow();
  const why = page === undefined ? "noPage" : refusalOf(page.address);
  if (page === undefined || why === "noPage") return refused("noPage");
  if (why !== undefined)
    return (await leadsToSignIn(page, opened)) ? ({ kind: "signIn", page } as const) : refused(why);
  const look = await workspace(openLook(searchNumber(search)));
  if (more && (!look?.pageUrl || !onePage(page.address, look.pageUrl))) return refused("otherPage");
  if (page.agentAtWork) return refused("agentAtWork");
  const site = new URL(page.address).host;
  // A card that named another AI than the one at work now is asked again.
  const says = agreed?.site === site && stillShown(agentOf(undefined), agreed.to);
  if (says) await workspace(agreeToSite(site));
  else if (!(await workspace(siteAgreed(site)))) {
    if (await page.asksSignIn()) return { kind: "signIn", page } as const;
    const { title, address } = page;
    return { kind: "ask", site, title, address } as const;
  }
  const had = new Set(look?.jobs.map(({ address }) => address));
  const reads = () => page.read(had);
  const read = await (opened === undefined ? reads() : readDrawn(reads, opened.hold, opened));
  if ("refused" in read)
    return read.refused === "signIn" ? ({ kind: "signIn", page } as const) : refused(read.refused);
  // The page can move on by itself while it is read, to one the person said no yes for.
  const moved = refusalOf(read.address);
  if (moved !== undefined) return refused(moved);
  if (new URL(read.address).host !== site) return refused("unreadable");
  return { kind: "read", read, site, page } as const;
}

/** Begins the first page of `id`, whose site joins a name that another search has too. */
const beginsAt = (id: number, page: Parameters<typeof beginRead>[1]) =>
  Effect.gen(function* () {
    const { name, pageUrl } = yield* lookOf(id);
    yield* beginRead(id, page);
    if (pageUrl !== null) return id;
    const twin = (yield* listSearches).some((other) => other.id !== id && other.name === name);
    if (twin) yield* renameSearch(id, nameWithSite(name, new URL(page.address).host));
    return id;
  });

const looking = (search: number) => ({ kind: "looking", search: String(search) }) as const;

/** Goes on with the look of `search` after the person's yes to the provider it asked about. */
async function confirms(
  options: FindFlowOptions,
  work: ReturnType<typeof works>,
  search: string,
): Promise<LookStarted> {
  const { workspace } = options;
  const id = Number(search);
  const asked = work.waits(id);
  // An answer to a question about another agent is no yes to this one.
  // They may have taken off all they look for since.
  if (asked?.stage === "searching" && !(await workspace(looksFor(id)))) return refused("noWords");
  if (!asked || !currentQuestion(options, asked.ask, options.agentOf(undefined)))
    await work.forget();
  else {
    const agreed = await keepYes(options, asked.ask, new AbortController().signal);
    // What they took off since is not searched for, so the pages are those of the words now.
    await workspace(
      asked.stage === "searching" ? beginSearch(id) : endLook(id, { stage: asked.stage }),
    );
    work.begin(id, asked.rest, agreed);
  }
  return looking(id);
}

/** What each press of the person's starts, once no other look is at work. */
function starters(
  options: FindFlowOptions,
  work: ReturnType<typeof works>,
  listed: ReturnType<typeof listedPages>,
) {
  const { workspace, failed } = options;
  const passwords = signIns(options);
  const here = async (ask: LookHere, stop: AbortSignal): Promise<LookStarted> => {
    const { search, wishes } = ask;
    const known = searchNumber(search);
    const page = await listed.reads(ask, stop, (opened) => readHere(options, ask, opened));
    if (page.kind === "signIn") {
      await passwords.notes(ask, page.page);
      return refused("signIn");
    }
    if (page.kind !== "read") return page;
    const { read, site } = page;
    const { stays, profile } = page.page;
    const at = { ...read, profile, ...passwords.placeOf(ask, page.page) };
    const begins = (id: number) => beginsAt(id, at);
    const adds = Effect.flatMap(addLook(searchNameOf(wishes, read.title, site), wishes), begins);
    // One the person removed meanwhile makes way for a new one.
    const id = await workspace(
      known === null ? adds : Effect.catchTag(begins(known), "SearchNotFound", () => adds),
    );
    // The list is read already, so a page that does not open beside it ends nothing.
    void stays().catch(failed);
    work.begin(id, stepsOf(options, id).reads(read));
    return looking(id);
  };
  const judge = async (search: string): Promise<LookStarted> => {
    const id = Number(search);
    await workspace(beginJudge(id));
    work.begin(id, stepsOf(options, id).judges);
    return looking(id);
  };
  const addsWish = async ({ search, text }: AddWish): Promise<LookStarted> => {
    const id = Number(search);
    const { wishes } = await workspace(lookOf(id));
    if (wishes.length >= WISHES_MAX) throw new Error("This list holds as many wishes as it may");
    await workspace(addWish(id, text));
    return judge(search);
  };
  const searchWeb = async (ask: SearchWeb): Promise<LookStarted> => {
    // The words go to the AI the page named, and to no other.
    const agent = options.agentOf(undefined);
    if (!stillShown(agent, ask.to)) return refused("agentChanged");
    const id = await workspace(toSearch(ask));
    if (id === undefined) return refused("noWords");
    work.begin(id, stepsOf({ ...options, agentOf: () => agent }, id).searches);
    return looking(id);
  };
  return { searchWeb, here, judge, addsWish };
}

export function findFlow(options: FindFlowOptions): FindFlow {
  const { workspace } = options;
  const work = works(options);
  // Presses wait for each other, so a second one finds the look of the first.
  const presses = oneAtATime();
  const inTurn = (step: () => Promise<LookStarted>) =>
    presses.inTurn(async (): Promise<LookStarted> => {
      if (work.closed()) return refused("unreadable");
      const busy = work.busy();
      return busy === undefined ? step() : { kind: "busy", search: String(busy) };
    });
  const listed = listedPages(options);
  /** Runs `step` unless a listed page opens now, as a press never waits behind that. */
  const free = (step: () => Promise<LookStarted>): Promise<LookStarted> => {
    const search = listed.busy();
    return search === undefined ? step() : Promise.resolve({ kind: "busy", search });
  };
  const { searchWeb, here, judge, addsWish } = starters(options, work, listed);
  const never = new AbortController().signal;
  return {
    search: (ask) => free(() => inTurn(() => searchWeb(ask))),
    here: (ask) =>
      free(() =>
        ask.page === null
          ? inTurn(() => here(ask, never))
          : listed.pressed(ask, (stop) => inTurn(() => here(ask, stop))),
      ),
    judge: (search) => free(() => inTurn(() => judge(search))),
    addWish: (add) => free(() => inTurn(() => addsWish(add))),
    asks: (search) => {
      const provider = work.waits(search)?.ask.provider;
      if (provider === undefined) return null;
      return { places: providerLabel(provider), eachTime: provider.service !== undefined };
    },
    confirm: (search) => free(() => inTurn(() => confirms(options, work, search))),
    stop: async (search) => {
      await listed.stop(search);
      await work.stop(Number(search));
    },
    remove: async (search) => {
      await listed.stop(search);
      // In turn, so no press starts it again on the way.
      await presses.inTurn(async () => {
        await work.stop(Number(search));
        await workspace(removeSearch(Number(search)));
      });
    },
    holds: listed.holds,
    start: () => workspace(stopLeftLooks),
    settled: async () => {
      await presses.idle();
      await work.settled();
    },
    quit: async () => {
      work.close();
      listed.close();
      await presses.idle();
      await work.stop();
    },
  };
}
