// The IPC handlers of the page that finds jobs (rule 26; ARCHITECTURE §6.6). The page names a
// search and a job by their ids alone, and never gives the address an application starts on.
import { addLook, listLooks, lookOf, setFilter, setWish } from "@applycalm/core/job-looks";
import { sayNo } from "@applycalm/core/job-standing";
import { seeList } from "@applycalm/core/look-again";
import { dropPage } from "@applycalm/core/look-pages";
import { forgetSite, listSites, siteAgreed } from "@applycalm/core/look-sites";
import { followSettings } from "@applycalm/core/search-agents";
import { renameSearch } from "@applycalm/core/searches";
import { type BrowserWindow, net, type WebContents } from "electron";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import { Effect, Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { profileOr } from "../shared/browser-profiles.ts";
import {
  AddWishSchema,
  FIND_CHANNELS,
  JobRowIdSchema,
  LookHereSchema,
  type PageRowId,
  type PageShown,
  NewLookSchema,
  PageRowIdSchema,
  SayNoSchema,
  SearchWebSchema,
  SeenLookSchema,
  SetFilterSchema,
  SetWishSchema,
  SiteHostSchema,
  StartChosenSchema,
} from "../shared/find-jobs.ts";
import { SCOUT_CHANNELS } from "../shared/scout.ts";
import {
  RenameSearchSchema,
  SearchAgentPickSchema,
  SearchIdSchema,
  searchNameOf,
} from "../shared/searches.ts";
import { checkStill } from "./asker.ts";
import { type Chosen, type ChosenOptions, startsChosen } from "./find-chosen.ts";
import { type FindFlow, type FindFlowOptions, findFlow } from "./find-flow.ts";
import { followsList, listTabOf } from "./find-more.ts";
import { asksToSignIn, type OpenPage, readList, unlessMoved } from "./find-page.ts";
import { opensListed } from "./find-listed.ts";
import { tellsOf } from "./find-hold.ts";
import type { ListTabs, OpenHow } from "./find-open.ts";
import type { Shown } from "./find-tabs.ts";
import { sinceProfile } from "./find-turns.ts";
import { listedLook, shownLook } from "./find-view.ts";
import { listTellsOf, watched, watchOf } from "./find-watch.ts";
import { type FollowedJobs, followedJobs } from "./followed-jobs.ts";
import { handle, handlePhone } from "./ipc.ts";
import { type PickServices, pickSearchAgent } from "./job-agent.ts";
import type { TabUsers } from "./job-readers.ts";
import { jobsTold } from "./jobs-told.ts";
import type { LimitWatch } from "./limit-watch.ts";
import { PHONE_FINDS } from "./phone-calls.ts";
import { phoneFind, type PhoneFindOptions, pressedHere } from "./phone-find.ts";
import { newJobsIn } from "./phone-looks.ts";
import type { ServedPhones } from "./phones-ipc.ts";
import { systemsStandIn } from "./test-run.ts";

interface FindServices
  extends
    Omit<
      FindFlowOptions,
      | "page"
      | "openPage"
      | "openBehind"
      | "online"
      | "changed"
      | "followedChanged"
      | "told"
      | "agentOf"
    >,
    Pick<ChosenOptions, "agentOf"> {
  /** The models each AI offers, which a pick for a search is checked against. */
  readonly providers: Pick<PickServices, "directModels"> & {
    readonly piCatalog: { readonly levels: PickServices["piLevels"] };
    readonly cliCatalog: {
      readonly listed: PickServices["cliListed"];
      readonly levels: PickServices["cliLevels"];
    };
  };
  /** The watch of the usage limits, which goes on with an application at a reset. */
  readonly limits: Pick<LimitWatch, "wait" | "phonesChanged">;
  readonly find: ListTabs;
  /** The applications at work, whose start and page reads this uses. */
  readonly jobs: Pick<ChosenOptions, "start"> & Pick<TabUsers, "readOnce">;
  /** Tells the person how a look ended. */
  readonly look: FindFlowOptions["told"];
  /** Tells the page that an application is new. */
  readonly changed: (application: number) => void;
}

export interface ServedFinds {
  /** Tells the page and the phones that something of a list changed. */
  readonly changed: () => void;
  /** Hears that an application changed, as one may have ended at a usage limit. */
  readonly jobChanged: (application?: number) => void;
  /** What a phone hears of the searches, once something of one changed or is new. */
  readonly newJobs: () => Promise<NeedsYou["newJobs"]>;
  /** Hears that the person may allow a phone no more. */
  readonly phonesChanged: () => void;
  /** Whether a search is at work. */
  readonly looks: () => boolean;
  /** Ends the look at work, and starts none after. */
  readonly quit: () => Promise<void>;
}

/** The person opens a job of the list, or the list's own page once more. */
const openRow = async (
  { workspace, find, settings }: Pick<FindServices, "workspace" | "find" | "settings">,
  { search, job, place }: typeof JobRowIdSchema.Type,
) => {
  const { jobs, pageUrl, profile } = await workspace(lookOf(Number(search)));
  const row = jobs.find(({ id }) => id === Number(job));
  const at = place === null ? row : row?.places.find(({ id }) => id === Number(place));
  const address = job === null ? pageUrl : at?.address;
  // The person may have removed that profile since.
  return address ? find.openJob(address, profileOr(settings(), profile ?? undefined)) : false;
};

/** What a web search needs: whether there is internet, and the way to a page it listed. */
const webOf = ({ find, settings }: Pick<FindServices, "find" | "settings">) => ({
  online: () => net.isOnline(),
  // The person may have removed that profile since.
  openPage: (address: string, profile: string | null, how?: OpenHow) =>
    find.openPage(address, profileOr(settings(), profile ?? undefined), how),
});

/** Opens a page the web search listed for the person to look at, or says why it did not. */
const openListed = async (
  services: Pick<FindServices, "workspace" | "find" | "settings">,
  page: PageRowId,
): Promise<PageShown> => {
  const { workspace } = services;
  const opened = await opensListed({ workspace, ...webOf(services) }, page);
  if (typeof opened !== "string") {
    // Nothing of it is read, so it may lead anywhere.
    opened.end();
    return "opened";
  }
  return opened === "cancelled" ? "away" : opened;
};

/** The web search for pages with jobs, and the presses that open a page or a job of a list. */
function servePages(
  window: BrowserWindow,
  services: FindServices,
  { search, holds }: Pick<FindFlow, "search" | "holds">,
  named: () => void,
) {
  handle(window, FIND_CHANNELS.search, SearchWebSchema, async (ask) => {
    const answer = await search(ask);
    // It is new, or named after its new words.
    if (answer.kind === "looking" && ask.wishes.length > 0) named();
    return answer;
  });
  handle(window, FIND_CHANNELS.holdsPage, PageRowIdSchema, holds);
  handle(window, FIND_CHANNELS.openPage, PageRowIdSchema, (page) => openListed(services, page));
  handle(window, FIND_CHANNELS.open, JobRowIdSchema, (row) => openRow(services, row));
}

/** What tells the page that a list changed, and that the jobs of followed employers did. */
interface Tells {
  readonly changed: () => void;
  readonly followedChanged: () => void;
}

/** What has the AI go on with a search, and what stops it. */
function serveWork(window: BrowserWindow, flow: FindFlow) {
  handle(window, FIND_CHANNELS.judge, SearchIdSchema, flow.judge);
  handle(window, FIND_CHANNELS.addWish, AddWishSchema, flow.addWish);
  handle(window, FIND_CHANNELS.confirm, SearchIdSchema, flow.confirm);
  handle(window, FIND_CHANNELS.stop, SearchIdSchema, (search, asker) => {
    checkStill(asker);
    return flow.stop(search);
  });
}

interface Naming extends Pick<FindServices, "workspace">, Tells {
  readonly flow: Pick<FindFlow, "remove">;
  /** Tells the sidebar. */
  readonly told: () => void;
}

/** A search gets another name, or goes, which a phone that has it open hears too. */
function serveNames(window: BrowserWindow, { flow, workspace, told, ...tells }: Naming) {
  const { changed, followedChanged } = tells;
  handle(window, CHANNELS.renameSearch, RenameSearchSchema, async ({ search, name }) => {
    await workspace(renameSearch(Number(search), name));
    told();
    changed();
  });
  // Here, as an AI at work on it has to end first.
  handle(window, CHANNELS.removeSearch, SearchIdSchema, async (search) => {
    await flow.remove(search);
    told();
    changed();
    followedChanged();
  });
}

/** The AI of a search is another one, which its page and a phone name before the person's yes. */
function serveAgents(
  window: BrowserWindow,
  { providers, ...services }: FindServices,
  { told, changed }: Pick<Naming, "told" | "changed">,
) {
  const { directModels, piCatalog, cliCatalog } = providers;
  const { levels: piLevels } = piCatalog;
  const { listed: cliListed, levels: cliLevels } = cliCatalog;
  const picks = { ...services, directModels, piLevels, cliListed, cliLevels };
  handle(window, CHANNELS.pickSearchAgent, SearchAgentPickSchema, async (pick) => {
    const accepted = await pickSearchAgent(picks, pick);
    told();
    changed();
    return accepted;
  });
  handle(window, CHANNELS.dropSearchAgent, SearchIdSchema, async (search) => {
    await services.workspace(followSettings(Number(search)));
    told();
    changed();
  });
}

/** What the person turns on and off in a list. */
function serveChoices(
  window: BrowserWindow,
  { workspace }: Pick<FindServices, "workspace">,
  { changed, followedChanged }: Tells,
) {
  handle(window, FIND_CHANNELS.setWish, SetWishSchema, async ({ search, text, on }) => {
    await workspace(setWish(Number(search), text, on));
    changed();
  });
  handle(window, FIND_CHANNELS.sayNo, SayNoSchema, async ({ search, job, no }, asker) => {
    checkStill(asker);
    await workspace(sayNo(Number(search), Number(job), no));
    changed();
    followedChanged();
  });
  handle(window, FIND_CHANNELS.dropPage, PageRowIdSchema, async ({ search, page }) => {
    await workspace(dropPage(Number(search), Number(page)));
    changed();
  });
  handle(window, FIND_CHANNELS.seen, SeenLookSchema, async ({ search, ended }, asker) => {
    checkStill(asker);
    if (await workspace(seeList(Number(search), ended))) changed();
  });
  handle(window, FIND_CHANNELS.setFilter, SetFilterSchema, async ({ search, label, keep }) => {
    await workspace(setFilter(Number(search), { label, keep }));
    changed();
  });
}

/** The one yes to the jobs the person chose. */
function serveStart(window: BrowserWindow, chosen: Chosen, { changed, followedChanged }: Tells) {
  handle(window, FIND_CHANNELS.start, StartChosenSchema, async (ask, asker) => {
    try {
      return await chosen.start(ask, asker);
    } finally {
      // One that fails midway started those before it.
      changed();
      followedChanged();
    }
  });
}

/** The sites a person let the agent read lists on, which Settings shows and forgets. */
function serveSites(window: BrowserWindow, workspace: FindServices["workspace"]) {
  handle(window, FIND_CHANNELS.sites, Schema.Undefined, () => workspace(listSites));
  handle(window, FIND_CHANNELS.forgetSite, SiteHostSchema, (site) => workspace(forgetSite(site)));
}

/** A page of the browser, with the one read of its list. */
const pageOf = ({ jobs, workspace, failed }: FindServices) => {
  const { readOnce } = jobs;
  const agreed = (site: string) => workspace(siteAgreed(site));
  return (shown: Shown<WebContents>): OpenPage => {
    const tells = tellsOf(shown.page);
    return {
      ...shown,
      tab: shown.page,
      tabId: shown.page.id,
      asksSignIn: () =>
        readOnce(shown.page, (reader) =>
          unlessMoved(tells, failed, (hears) => asksToSignIn(reader, hears)),
        ),
      read: (had) =>
        readOnce(shown.page, (reader) =>
          unlessMoved(tells, failed, (hears) => readList(reader, had, hears)),
        ),
      watches: () => watchOf(listTellsOf(shown.page), shown.address),
      stays: async (watch) => {
        const page = await watched(watch, shown.stays, (stays) => stays === shown.page);
        if (page === undefined) return undefined;
        const tab = listTabOf(page, { readOnce, agreed, failed });
        const opened = page !== shown.page;
        const follows = opened ? watchOf(tab.tells, shown.address) : watch;
        return { follow: (address) => followsList(tab, { address, watch: follows, opened }) };
      },
    };
  };
};

/** The browser as a look uses it: the page on show, and one that opens for a look again. */
function pagesOf(services: FindServices): Pick<FindFlowOptions, "page" | "openBehind"> {
  const { find, settings } = services;
  const pageAt = pageOf(services);
  return {
    page: () => {
      const shown = find.onShow();
      return shown && pageAt(shown);
    },
    openBehind: async (address, profile, how) => {
      // The person may have removed that profile since.
      const opened = await find.openBehind(
        address,
        profileOr(settings(), profile ?? undefined),
        how,
      );
      if (typeof opened === "string" || !("shown" in opened)) return opened;
      return { ...opened, page: pageAt(opened.shown) };
    },
  };
}

/** The searches as a phone reads them and looks again, and what each phone hears of them. */
function servePhones(
  { workspace, agentOf, failed }: FindServices,
  { flow, started, changed }: Pick<PhoneFindOptions, "flow" | "started" | "changed">,
) {
  const phones = phoneFind({ workspace, agentOf, flow, started, changed, failed });
  handlePhone(PHONE_FINDS.look, SearchIdSchema, phones.read);
  handlePhone(PHONE_FINDS.again, SearchIdSchema, phones.again);
  return phones;
}

/** Tells the page on a channel, and it and the phones that a search changed, which it counts. */
function newsOf(window: BrowserWindow, tellsPhones: () => void) {
  let changes = 0;
  const tell = (channel: string) => {
    if (!window.isDestroyed()) window.webContents.send(channel);
  };
  return {
    tell,
    changes: () => changes,
    changed: () => {
      changes += 1;
      tell(FIND_CHANNELS.changed);
      tellsPhones();
    },
    followedChanged: () => tell(SCOUT_CHANNELS.changed),
  };
}

/** What a phone hears of the searches, after `changes` of them since the app started. */
async function newJobs(
  workspace: FindServices["workspace"],
  changes: number,
): Promise<NeedsYou["newJobs"]> {
  const fresh = newJobsIn((await workspace(listLooks)).map(listedLook));
  return changes === 0 && fresh.length === 0 ? undefined : { at: changes, fresh };
}

/** The searches as the page lists and shows them. */
function serveLists(
  window: BrowserWindow,
  workspace: FindServices["workspace"],
  { flow, followed }: { readonly flow: FindFlow; readonly followed: FollowedJobs },
) {
  handle(window, FIND_CHANNELS.list, Schema.Undefined, async () =>
    (await workspace(listLooks)).map(listedLook),
  );
  handle(window, FIND_CHANNELS.get, SearchIdSchema, async (id) => {
    const search = Number(id);
    const gone = Effect.catchTag(lookOf(search), "SearchNotFound", () => Effect.succeed(null));
    const look = await workspace(gone);
    const shown = look && (await workspace(sinceProfile(look)));
    return shown && shownLook(shown, flow.asks(search), await followed.standing());
  });
}

/** Answers the page that finds jobs, and counts each look the app left at work as stopped. */
export function serveFinds(
  window: BrowserWindow,
  services: FindServices,
  phonesNow: () => Pick<ServedPhones, "looksChanged"> | undefined,
): ServedFinds {
  const { workspace, jobs, look: told, failed } = services;
  const { tell, changes, ...both } = newsOf(window, () => phonesNow()?.looksChanged());
  const { changed, followedChanged } = both;
  const standIn = systemsStandIn(process.env, APPLYCALM_TEST_BUILD);
  const followed = followedJobs(workspace, standIn);
  const browser = { ...webOf(services), ...pagesOf(services) };
  const flow = findFlow({ ...services, ...browser, standIn, ...both, told });
  const chosen = startsChosen({ ...services, start: jobs.start, goOnAt: services.limits.wait });
  const jobTold = jobsTold(workspace, followedChanged);
  const phones = servePhones(services, { flow, started: chosen.settled, changed });
  serveLists(window, workspace, { flow, followed });
  handle(window, FIND_CHANNELS.add, NewLookSchema, async ({ wishes }) => {
    const id = await workspace(addLook(searchNameOf(wishes), wishes));
    changed();
    tell(CHANNELS.searchesChanged);
    return String(id);
  });
  const own = pressedHere(flow, phones);
  servePages(window, services, own, () => tell(CHANNELS.searchesChanged));
  handle(window, FIND_CHANNELS.here, LookHereSchema, async (ask) => {
    const answer = await own.here(ask);
    // A press on a page with no search open made one, which the sidebar names at once.
    if (answer.kind === "looking" && answer.search !== ask.search) tell(CHANNELS.searchesChanged);
    return answer;
  });
  serveWork(window, own);
  const names = { told: () => tell(CHANNELS.searchesChanged), ...both };
  serveNames(window, { flow, workspace, ...names });
  serveAgents(window, services, names);
  serveSites(window, workspace);
  serveChoices(window, { workspace }, both);
  serveStart(window, chosen, both);
  void Promise.all([flow.start(), chosen.resume()]).catch(failed);
  return {
    changed,
    jobChanged: (application) => {
      void chosen.jobChanged(application).catch(failed);
      if (application !== undefined) void jobTold(application).catch(failed);
      // The phones hear of an application by themselves.
      tell(FIND_CHANNELS.changed);
    },
    newJobs: () => newJobs(workspace, changes()),
    phonesChanged: () => {
      phones.phonesChanged();
      void services.limits.phonesChanged().catch(failed);
    },
    looks: () => flow.busy() !== undefined,
    quit: flow.quit,
  };
}
