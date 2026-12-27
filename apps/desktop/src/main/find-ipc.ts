// The IPC handlers of the page that finds jobs (rule 26; ARCHITECTURE §6.6). The page names a
// search and a job by their ids alone, and never gives the address an application starts on.
import {
  addLook,
  forgetSite,
  listLooks,
  listSites,
  lookOf,
  setFilter,
  setWish,
} from "@applycalm/core/job-looks";
import type { BrowserWindow } from "electron";
import { Effect, Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { profileOr } from "../shared/browser-profiles.ts";
import {
  AddWishSchema,
  FIND_CHANNELS,
  JobRowIdSchema,
  LookHereSchema,
  NewLookSchema,
  SetFilterSchema,
  SetWishSchema,
  SiteHostSchema,
  StartChosenSchema,
} from "../shared/find-jobs.ts";
import { SearchIdSchema, searchNameOf } from "../shared/searches.ts";
import { type ChosenOptions, startsChosen } from "./find-chosen.ts";
import { type FindFlowOptions, findFlow } from "./find-flow.ts";
import { readList } from "./find-page.ts";
import type { FindTabs } from "./find-tabs.ts";
import { profileToJudge } from "./find-turns.ts";
import { listedLook, shownLook } from "./find-view.ts";
import { handle } from "./ipc.ts";
import type { TabUsers } from "./job-readers.ts";
import type { LookTold } from "./look-notice.ts";

interface FindServices
  extends
    Omit<FindFlowOptions, "page" | "changed" | "told" | "agentOf">,
    Pick<ChosenOptions, "goOnAt" | "agentOf"> {
  readonly find: FindTabs;
  /** The applications at work, whose start and page reads this uses. */
  readonly jobs: Pick<ChosenOptions, "start"> & Pick<TabUsers, "readOnce">;
  /** Tells the person how a look ended. */
  readonly look: (told: LookTold) => void;
  /** Tells the page that an application is new. */
  readonly changed: (application: number) => void;
}

export interface ServedFinds {
  /** Hears that an application changed, as one may have ended at a usage limit. */
  readonly jobChanged: (application?: number) => void;
  /** Ends the look at work, and starts none after. */
  readonly quit: () => Promise<void>;
}

/** The person opens a job of the list, or the list's own page once more. */
const openRow = async (
  { workspace, find, settings }: Pick<FindServices, "workspace" | "find" | "settings">,
  { search, job }: typeof JobRowIdSchema.Type,
) => {
  const { jobs, pageUrl, profile } = await workspace(lookOf(Number(search)));
  const address = job === null ? pageUrl : jobs.find(({ id }) => id === Number(job))?.address;
  // The person may have removed that profile since.
  return address ? find.openJob(address, profileOr(settings(), profile ?? undefined)) : false;
};

/** A look that ended for want of a profile is one to compare, once the person added their work. */
const sinceProfile = (look: Effect.Success<ReturnType<typeof lookOf>>) =>
  Effect.gen(function* () {
    if (look.problem !== "noProfile" || (yield* profileToJudge) === undefined) return look;
    return { ...look, stage: "done", problem: null } as const;
  });

/** What the person turns on and off in a list. */
function serveChoices(
  window: BrowserWindow,
  workspace: FindServices["workspace"],
  changed: () => void,
) {
  handle(window, FIND_CHANNELS.setWish, SetWishSchema, async ({ search, text, on }) => {
    await workspace(setWish(Number(search), text, on));
    changed();
  });
  handle(window, FIND_CHANNELS.setFilter, SetFilterSchema, async ({ search, label, keep }) => {
    await workspace(setFilter(Number(search), { label, keep }));
    changed();
  });
}

/** The sites a person let the agent read lists on, which Settings shows and forgets. */
function serveSites(window: BrowserWindow, workspace: FindServices["workspace"]) {
  handle(window, FIND_CHANNELS.sites, Schema.Undefined, () => workspace(listSites));
  handle(window, FIND_CHANNELS.forgetSite, SiteHostSchema, (site) => workspace(forgetSite(site)));
}

/** Tells the person how a look ended, by its search's name. */
const tellsOf =
  ({ workspace, look, failed }: FindServices): FindFlowOptions["told"] =>
  (search, news) => {
    workspace(lookOf(search))
      .then(({ name, jobs }) => look({ search, name, news, jobs: jobs.length }))
      .catch(failed);
  };

/** The page on show, with the one read of its list. */
const pageOf =
  ({ find, jobs, failed }: FindServices): FindFlowOptions["page"] =>
  () => {
    const shown = find.onShow();
    if (shown === undefined) return undefined;
    return {
      ...shown,
      read: (had) => jobs.readOnce(shown.page, (reader) => readList(reader, had, failed)),
    };
  };

/** Answers the page that finds jobs, and counts each look the app left at work as stopped. */
export function serveFinds(window: BrowserWindow, services: FindServices): ServedFinds {
  const { workspace, jobs, failed } = services;
  const tell = (channel: string) => {
    if (!window.isDestroyed()) window.webContents.send(channel);
  };
  const changed = () => tell(FIND_CHANNELS.changed);
  const flow = findFlow({
    ...services,
    changed,
    told: tellsOf(services),
    page: pageOf(services),
  });
  const chosen = startsChosen({ ...services, start: jobs.start });
  handle(window, FIND_CHANNELS.list, Schema.Undefined, async () =>
    (await workspace(listLooks)).map(listedLook),
  );
  handle(window, FIND_CHANNELS.get, SearchIdSchema, async (id) => {
    const search = Number(id);
    const gone = Effect.catchTag(lookOf(search), "SearchNotFound", () => Effect.succeed(null));
    const look = await workspace(gone);
    return look && shownLook(await workspace(sinceProfile(look)), flow.asks(search));
  });
  handle(window, FIND_CHANNELS.add, NewLookSchema, async ({ wishes }) => {
    const id = await workspace(addLook(searchNameOf(wishes), wishes));
    changed();
    tell(CHANNELS.searchesChanged);
    return String(id);
  });
  handle(window, FIND_CHANNELS.here, LookHereSchema, async (ask) => {
    const answer = await flow.here(ask);
    // A press on a page with no search open made one, which the sidebar names at once.
    if (answer.kind === "looking" && answer.search !== ask.search) tell(CHANNELS.searchesChanged);
    return answer;
  });
  handle(window, FIND_CHANNELS.judge, SearchIdSchema, flow.judge);
  handle(window, FIND_CHANNELS.addWish, AddWishSchema, flow.addWish);
  handle(window, FIND_CHANNELS.confirm, SearchIdSchema, flow.confirm);
  handle(window, FIND_CHANNELS.stop, SearchIdSchema, flow.stop);
  serveChoices(window, workspace, changed);
  serveSites(window, workspace);
  handle(window, FIND_CHANNELS.open, JobRowIdSchema, (row) => openRow(services, row));
  handle(window, FIND_CHANNELS.start, StartChosenSchema, async (ask) => {
    const result = await chosen.start(ask);
    changed();
    return result;
  });
  void Promise.all([flow.start(), chosen.resume()]).catch(failed);
  return {
    jobChanged: (application) => {
      void chosen.jobChanged(application).catch(failed);
      changed();
    },
    quit: flow.quit,
  };
}
