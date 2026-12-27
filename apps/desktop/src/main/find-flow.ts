// A look for jobs on the page the person has open (ARCHITECTURE §6.6): their press, the site's
// card, the turn that reads the page and the one that judges its jobs, and before them the web
// search that finds such pages. One runs at a time.
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import { JOBS_MAX } from "@applycalm/core/job-groups";
import {
  addLook,
  addWish,
  ASKS,
  beginJudge,
  beginRead,
  endLook,
  forgetAsked,
  keepJudged,
  type LookEnd,
  lookOf,
  stopLeftLooks,
  toJudge,
} from "@applycalm/core/job-looks";
import { beginSearch, keepPages } from "@applycalm/core/look-pages";
import { agreeToSite, siteAgreed } from "@applycalm/core/look-sites";
import { listSearches, removeSearch, renameSearch, SearchNotFound } from "@applycalm/core/searches";
import { Effect } from "effect";
import {
  type AddWish,
  type Look,
  type LookHere,
  type LookRefused,
  type LookStarted,
  onePage,
  type PageRowId,
  type SearchWeb,
  WISHES_MAX,
} from "../shared/find-jobs.ts";
import { nameWithSite, searchNameOf, searchNumber } from "../shared/searches.ts";
import { linkOnly } from "../shared/shown-agent.ts";
import { type AgentTurnOptions, currentQuestion, keepYes } from "./cv-import-flow.ts";
import { providerLabel } from "./cv-import-run.ts";
import { listedPages, type Opened, type OpensListed } from "./find-listed.ts";
import { readDrawn } from "./find-open.ts";
import { type Held, type OpenPage, refusalOf } from "./find-page.ts";
import { searchingTurn } from "./find-pages.ts";
import { readsList, type ToRead } from "./find-reads.ts";
import { leadsToSignIn, signIns } from "./find-sign-in.ts";
import { type Asked, endOf, failedBy, type Rest } from "./find-steps.ts";
import { cvsToJudge, judgingTurn, profileToJudge, type TurnHow } from "./find-turns.ts";
import { watched } from "./find-watch.ts";
import { looksFor, toSearch } from "./find-words.ts";
import { type LookTold, newsOf } from "./look-notice.ts";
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
  const reads = (begun: ToRead) => readsList(options, search, begun, judges(new Set()));
  const searches =
    (sought: readonly string[]): Rest =>
    async (how) => {
      if (linkOnly(shownAgent(options.agentOf(undefined)))) return failedBy("noSearch");
      if (!options.online()) return failedBy("offline");
      const turned = await searchingTurn(options, sought, how);
      if (turned.kind === "refused" && turned.reason !== "usageLimit" && !options.online())
        return failedBy("offline");
      if (turned.kind !== "found")
        return endOf(turned, { rest: searches(sought), anew: searches, stage: "searching" });
      if ("none" in turned.found) return failedBy(turned.found.none);
      const fresh = await workspace(keepPages(search, turned.found.pages));
      return fresh === 0 ? failedBy("noPages") : { stage: "done" };
    };
  return { searches, reads, judges: judges(new Set()) };
}

interface Work {
  readonly search: number;
  readonly stop: AbortController;
  readonly done: Promise<unknown>;
}

/** Ends a look and tells the person of it. */
const endsLook =
  ({ workspace, told }: Pick<FindFlowOptions, "workspace" | "told">) =>
  async (search: number, ended: LookEnd) => {
    await workspace(endLook(search, ended));
    const news = await workspace(newsOf(search));
    if (news !== undefined) told(news);
  };

/** The look at work, and the one that waits for a yes to its provider. */
function works({ workspace, changed, told, failed }: FindFlowOptions) {
  let now: Work | undefined;
  let waits: (Asked & { readonly search: number }) | undefined;
  let closed = false;
  /** Lets go of what the look that waits for a yes holds, as nobody goes on with it. */
  const drops = () => {
    waits?.lets?.();
    waits = undefined;
  };
  const ends = endsLook({ workspace, told });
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
      if (waits?.rest === rest) waits = undefined;
      drops();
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
    /** Lets go of the question of `search`, which is gone. */
    drop: (search: number) => {
      if (waits?.search === search) drops();
    },
    forget: async () => {
      drops();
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
      drops();
    },
  };
}

const refused = (why: LookRefused) => ({ kind: "refused", why }) as const;

/** The search a press reads into, or nothing for a new one or one the person removed meanwhile. */
const openLook = (search: number | null) =>
  search === null
    ? Effect.succeed(undefined)
    : Effect.catchTag(lookOf(search), "SearchNotFound", () => Effect.succeed(undefined));

/** Reads `page`, whose site the person said yes for, or says why there is no list of theirs. */
async function readsFirst(page: OpenPage, had: ReadonlySet<string>, opened: Opened | undefined) {
  const reads = () => page.read(had);
  const read = await (opened === undefined ? reads() : readDrawn(reads, opened.hold, opened));
  if ("refused" in read)
    return read.refused === "signIn" ? ({ kind: "signIn", page } as const) : refused(read.refused);
  // The page can move on by itself while it is read, to one the person said no yes for.
  const moved = refusalOf(read.address);
  if (moved !== undefined) return refused(moved);
  if (!onConfirmedSite(read.address, [page.address])) return refused("unreadable");
  return { kind: "read", read } as const;
}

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
  // From here on the person's press in the page counts, also while it is read for the first time.
  const watch = page.watches();
  const first = await watched(
    watch,
    () => readsFirst(page, had, opened),
    ({ kind }) => kind === "read",
  );
  if (first.kind !== "read") return first;
  const { read } = first;
  // What the page showed is in the list, so the press asks for what comes after it.
  // The person may have shown more there themselves, which a turn reads first.
  const { read: shown, left } = read.page.standing(had);
  const isKnown = look?.pageRead === true && look.pageUrl === read.address;
  const known = more && isKnown && shown > 0 && left === 0;
  return { kind: "read", read, site, page, watch, later: more, known } as const;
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

/**
 * Follows the list the look read, in the tab `stays` leaves it in. What keeps it from a tab of its
 * own is told, and then the person shows more of it themselves.
 */
const followsFrom =
  ({ failed }: Pick<FindFlowOptions, "failed">, stays: Promise<Held | undefined>) =>
  async (address: string) => {
    try {
      return (await stays)?.follow(address);
    } catch (error) {
      failed(error);
      return undefined;
    }
  };

const looking = (search: number) => ({ kind: "looking", search: String(search) }) as const;

/** Goes on with the look of `search` after the person's yes to the provider it asked about. */
async function confirms(
  options: FindFlowOptions,
  work: ReturnType<typeof works>,
  search: string,
): Promise<LookStarted> {
  const id = Number(search);
  const asked = work.waits(id);
  // An answer to a question about another agent is no yes to this one.
  // They may have taken off all they look for since.
  if (asked?.stage === "searching" && !(await options.workspace(looksFor(id))))
    return refused("noWords");
  if (!asked || !currentQuestion(options, asked.ask, options.agentOf(undefined)))
    await work.forget();
  else {
    const agreed = await keepYes(options, asked.ask, new AbortController().signal);
    // What they took off since is not searched for, so the pages are those of the words now.
    const sought = asked.anew && (await options.workspace(beginSearch(id)));
    if (sought?.length === 0) return refused("noWords");
    if (sought === undefined) await options.workspace(endLook(id, { stage: asked.stage }));
    work.begin(id, (sought && asked.anew?.(sought)) ?? asked.rest, agreed);
  }
  return looking(id);
}

/** What each press of the person's starts, once no other look is at work. */
function starters(
  options: FindFlowOptions,
  work: ReturnType<typeof works>,
  listed: ReturnType<typeof listedPages>,
) {
  const { workspace } = options;
  const passwords = signIns(options);
  const here = async (ask: LookHere, stop: AbortSignal): Promise<LookStarted> => {
    const { search, wishes } = ask;
    const known = searchNumber(search);
    // The whole list goes to the AI at work now, which the site's card named, and to no other.
    const agent = options.agentOf(undefined);
    const own = { ...options, agentOf: () => agent };
    const page = await listed.reads(ask, stop, (opened) => readHere(own, ask, opened));
    if (page.kind === "signIn") {
      await passwords.notes(ask, page.page);
      return refused("signIn");
    }
    if (page.kind !== "read") return page;
    const { read, site, later, known: shown, watch } = page;
    const { stays, profile } = page.page;
    const at = { ...read, profile, later, ...passwords.placeOf(ask, page.page) };
    const begins = (id: number) => beginsAt(id, at);
    const adds = Effect.flatMap(addLook(searchNameOf(wishes, read.title, site), wishes), begins);
    // One the person removed meanwhile makes way for a new one.
    const id = await watched(watch, () =>
      workspace(
        known === null ? adds : Effect.catchTag(begins(known), "SearchNotFound", () => adds),
      ),
    );
    // The page is read already, so one that does not open beside its list ends nothing.
    const follow = followsFrom(options, stays(watch));
    work.begin(id, stepsOf(own, id).reads({ read, later, known: shown, follow }));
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
    const begun = await workspace(toSearch(ask));
    if (begun === undefined) return refused("noWords");
    const steps = stepsOf({ ...options, agentOf: () => agent }, begun.id);
    work.begin(begun.id, steps.searches(begun.sought));
    return looking(begun.id);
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
        work.drop(Number(search));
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
