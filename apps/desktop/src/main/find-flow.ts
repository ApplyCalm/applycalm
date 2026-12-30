// A look for jobs on the page the person has open (ARCHITECTURE §6.6): their press, the site's
// card, the turn that reads the page and the one that judges its jobs, and before them the web
// search that finds such pages. One runs at a time.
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
import { listSearches, removeSearch, renameSearch, SearchNotFound } from "@applycalm/core/searches";
import { Effect } from "effect";
import {
  type AddWish,
  type Look,
  type LookHere,
  type LookStarted,
  type PageRowId,
  type SearchWeb,
  WISHES_MAX,
} from "../shared/find-jobs.ts";
import { nameWithSite, searchNameOf, searchNumber } from "../shared/searches.ts";
import { linkOnly } from "../shared/shown-agent.ts";
import { type AgentTurnOptions, currentQuestion, keepYes } from "./cv-import-flow.ts";
import { providerLabel } from "./cv-import-run.ts";
import { beginsAgain, missedPage } from "./find-again.ts";
import { beginsFollowed, joinsFollowed } from "./find-followed.ts";
import { followsFrom, openLook, readHere, refused } from "./find-here.ts";
import { listedPages, type OpensListed } from "./find-listed.ts";
import type { OpenPage } from "./find-page.ts";
import { searchingTurn } from "./find-pages.ts";
import { openQuestion } from "./find-question.ts";
import { readsList, type ToRead } from "./find-reads.ts";
import { signIns } from "./find-sign-in.ts";
import { endOf, failedBy, type Rest } from "./find-steps.ts";
import { cvsToJudge, judgingTurn, profileToJudge, type TurnHow } from "./find-turns.ts";
import { watched } from "./find-watch.ts";
import { looksFor, toSearch } from "./find-words.ts";
import { mayReadOf } from "./followed-jobs.ts";
import { type LookTold, newsOf } from "./look-notice.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { type Agreed, shownAgent } from "./run-agent.ts";
import { stillShown } from "./stand-in.ts";

export interface FindFlowOptions extends AgentTurnOptions, OpensListed {
  /** The page on show, or none. */
  readonly page: () => OpenPage | undefined;
  readonly online: () => boolean;
  /** In a test build, the server that answers for the systems with public job lists. */
  readonly standIn?: string | undefined;
  /** Tells the page that a look changed. */
  readonly changed: () => void;
  /** Tells the page that other jobs of followed employers wait now. */
  readonly followedChanged: () => void;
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
  /** The search a press or a look is at work on now, if any. */
  readonly busy: () => number | undefined;
  /** Whether the listed page whose card waits is still the one on show. */
  readonly holds: (page: PageRowId) => boolean;
  /** Lets go of that page, as nobody is to answer its card. */
  readonly lets: (page: PageRowId) => void;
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
      const jobs = open
        .filter(({ id, address }) => !tried.has(id) && mayReadOf(address))
        .slice(0, JOBS_MAX);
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
  return { searches, reads, judges: judges(new Set()), judgesBut: judges };
}

interface Work {
  readonly search: number;
  readonly stop: AbortController;
  readonly done: Promise<unknown>;
}

/** Ends a look and tells the person of it. One that can't be told has ended all the same. */
const endsLook = ({
  workspace,
  told,
  failed,
}: Pick<FindFlowOptions, "workspace" | "told" | "failed">) => {
  const tells = async (search: number) => {
    const news = await workspace(newsOf(search));
    if (news !== undefined) told(news);
  };
  return async (search: number, ended: LookEnd) => {
    await workspace(endLook(search, ended));
    await tells(search).catch(failed);
  };
};

/** The look at work, and the one that waits for a yes to its provider. */
function works({ workspace, changed, told, failed }: FindFlowOptions) {
  let now: Work | undefined;
  let closed = false;
  const question = openQuestion({ workspace, changed });
  const ends = endsLook({ workspace, told, failed });
  const run = async (search: number, rest: Rest, how: TurnHow) => {
    try {
      const ended = await rest(how);
      if ("ask" in ended) question.keeps(ended, search);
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
    question,
    begin: (search: number, rest: Rest, agreed: Agreed = {}) => {
      question.goesOn(rest);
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
      question.drops();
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
      question.drops();
    },
  };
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
  const id = Number(search);
  const asked = work.question.of(id);
  // An answer to a question about another agent is no yes to this one.
  // They may have taken off all they look for since.
  if (asked?.stage === "searching" && !(await options.workspace(looksFor(id))))
    return refused("noWords");
  // The page that said yes had not heard yet that another search asks now.
  if (!asked && work.question.isElse(id)) options.changed();
  else if (!asked || !currentQuestion(options, asked.ask, options.agentOf(undefined)))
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

/** The presses that change what is looked for, once no other look is at work. */
function changers(
  options: FindFlowOptions,
  work: ReturnType<typeof works>,
  judge: (search: string) => Promise<LookStarted>,
) {
  const { workspace } = options;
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
  return { searchWeb, addsWish };
}

/** Compares the new jobs of the employers the person chose, with the AI at work now. */
async function comparesFollowed(
  options: FindFlowOptions,
  work: ReturnType<typeof works>,
  ask: Parameters<typeof beginsFollowed>[1],
): Promise<LookStarted> {
  const agent = options.agentOf(undefined);
  const own = { ...options, agentOf: () => agent };
  const begun = await beginsFollowed(own, ask, (id, left) => stepsOf(own, id).judgesBut(left));
  if (begun.kind !== "begins") return begun;
  work.begin(begun.search, begun.rest);
  return looking(begun.search);
}

/** Compares the jobs of a search anew, with the AI at work now. */
const judgesAnew =
  (options: FindFlowOptions, work: ReturnType<typeof works>) =>
  async (search: string): Promise<LookStarted> => {
    const id = Number(search);
    const agent = options.agentOf(undefined);
    await options.workspace(beginJudge(id));
    work.begin(id, stepsOf({ ...options, agentOf: () => agent }, id).judges);
    return looking(id);
  };

/** What each press of the person's starts, once no other look is at work. */
function starters(
  options: FindFlowOptions,
  work: ReturnType<typeof works>,
  listed: ReturnType<typeof listedPages>,
) {
  const { workspace } = options;
  const passwords = signIns(options);
  const here = async (ask: LookHere, stop: AbortSignal): Promise<LookStarted> => {
    const { search, wishes, followed } = ask;
    if (followed !== undefined && !ask.again)
      return comparesFollowed(options, work, { wishes, followed });
    const known = searchNumber(search);
    const look = await workspace(openLook(known));
    // The person removed the search, and there is nothing to tell of it.
    if (ask.again && look === undefined) return refused("cancelled");
    if (ask.again || (look !== undefined && missedPage(look, ask) !== undefined))
      return lookAgain(ask, stop);
    // The whole list goes to the AI at work now, which the site's card named, and to no other.
    const agent = options.agentOf(undefined);
    const own = { ...options, agentOf: () => agent };
    const page = await listed.reads(ask, stop, (opened) => readHere(own, ask, opened));
    if (page.kind === "signIn") {
      await passwords.notes(ask, page.page);
      return refused("signIn");
    }
    if (page.kind === "ask") return { ...page, page: ask.page };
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
  /** Looks at each list of the search anew, with the AI at work now. */
  const lookAgain = async (ask: LookHere, stop: AbortSignal): Promise<LookStarted> => {
    const search = Number(ask.search);
    const agent = options.agentOf(undefined);
    const own = { ...options, agentOf: () => agent };
    const joined = await joinsFollowed(own, ask, stepsOf(own, search).judgesBut);
    if ("kind" in joined) return joined;
    const begun = await beginsAgain({ options: own, listed, passwords, ...joined }, ask, stop);
    if (begun.kind !== "begins") {
      await work.question.lapses();
      return begun;
    }
    work.begin(search, begun.rest);
    return looking(search);
  };
  return { here, judge: judgesAnew(options, work) };
}

/** The provider the look of `search` waits for a yes to, as the person reads it. */
const askedBy =
  (work: ReturnType<typeof works>): FindFlow["asks"] =>
  (search) => {
    const provider = work.question.of(search)?.ask.provider;
    if (provider === undefined) return null;
    return { places: providerLabel(provider), eachTime: provider.service !== undefined };
  };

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
  const { here, judge } = starters(options, work, listed);
  const { searchWeb, addsWish } = changers(options, work, judge);
  const never = new AbortController().signal;
  return {
    search: (ask) => free(() => inTurn(() => searchWeb(ask))),
    here: (ask) =>
      free(() =>
        ask.page === null && !ask.again
          ? inTurn(() => here(ask, never))
          : listed.pressed(ask, (stop) => inTurn(() => here(ask, stop))),
      ),
    judge: (search) => free(() => inTurn(() => judge(search))),
    addWish: (add) => free(() => inTurn(() => addsWish(add))),
    asks: askedBy(work),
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
        if (work.question.of(Number(search))) work.question.drops();
        listed.letsAll(search);
      });
    },
    busy: () => searchNumber(listed.busy() ?? null) ?? work.busy(),
    holds: listed.holds,
    lets: listed.lets,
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
