// The page's calls for the browser's profiles (ARCHITECTURE §4.1). Only the person makes them: the
// agent's tools have none.
import { dirname } from "node:path";
import { partitionOf } from "@applycalm/browser-engine/browser-profiles";
import type { Resolve } from "@applycalm/browser-engine/guard/public";
import { resolverOf } from "@applycalm/browser-engine/resolver";
import { sessionOf } from "@applycalm/browser-engine/tab";
import { type BrowserWindow, session } from "electron";
import type { i18n } from "i18next";
import { MadeProfileSchema, ProfileIdSchema, ProfileSchema } from "../shared/browser-profiles.ts";
import {
  PROFILE_CHANNELS,
  ProfileAddSchema,
  ProfileGiveSchema,
  ProfileOfSchema,
} from "../shared/profile-calls.ts";
import { type BrowserProfiles, browserProfiles } from "./browser-profiles.ts";
import { handle } from "./ipc.ts";
import type { KeptThere } from "./job-page-close.ts";
import type { JobRuns } from "./job-run.ts";
import { eraseProfile, sitesIn } from "./profile-data.ts";
import type { ProfilePages } from "./profile-pages.ts";
import type { SettingsKeeper } from "./settings-store.ts";
import { appSites } from "./sites-saved.ts";
import type { Workspace } from "./workspace.ts";

type Runs = Pick<JobRuns, "betweenTurns" | "keepsTabs" | "movesTabs" | "keptIn" | "clearsPages">;

interface Served {
  readonly profiles: BrowserProfiles;
  readonly pages: ProfilePages;
  readonly runs: Runs;
}

const numberOf = (application: string | null) =>
  application === null ? undefined : Number(application);

/** What the page asks of a profile's pages: what keeps them there, and Clear data. */
function clearing({ profiles, pages, runs }: Served) {
  const tabsIn = (id: string) => ({
    pages: () => pages.in(id),
    uses: (application: number) => profiles.of(application) === id,
  });
  const told = async (kept: readonly KeptThere[]) => {
    const ids = kept.flatMap(({ application }) => application ?? []);
    const named = ids.length === 0 ? [] : await profiles.named(ids);
    return kept.map(({ application, why }) => {
      const id = application === undefined ? null : String(application);
      return {
        application: id,
        name: named.find((one) => one.application === id)?.name ?? null,
        why,
      };
    });
  };
  return {
    keeps: (id: string) => told(runs.keptIn(tabsIn(id))),
    clear: async (id: string) => {
      const erase = async (over: AbortSignal) => {
        // A removed profile's session would make its folder again.
        profiles.needs(id);
        await eraseProfile(id, over);
      };
      return told(await runs.clearsPages(tabsIn(id), erase));
    },
  };
}

/** Answers the page's calls for `profiles`. */
function serveProfiles(window: BrowserWindow, served: Served): void {
  const { profiles, pages, runs } = served;
  const { keeps, clear } = clearing(served);
  handle(window, PROFILE_CHANNELS.add, ProfileAddSchema, ({ name }) => profiles.add(name));
  handle(window, PROFILE_CHANNELS.rename, ProfileSchema, profiles.rename);
  handle(window, PROFILE_CHANNELS.choose, ProfileIdSchema, (id) =>
    runs.betweenTurns(() => profiles.choose(id, pages.closes(undefined).pages > 0)),
  );
  handle(window, PROFILE_CHANNELS.use, ProfileIdSchema, async (id) => {
    profiles.needs(id);
    return {
      sites: await sitesIn(id),
      atWork: await profiles.atWork(id),
      keeps: await keeps(id),
    };
  });
  handle(window, PROFILE_CHANNELS.clear, ProfileIdSchema, clear);
  handle(window, PROFILE_CHANNELS.remove, MadeProfileSchema, (id) =>
    runs.betweenTurns(() =>
      profiles.remove(id, async () => {
        pages.close(id);
        // It is out of the settings by now.
        appSites.removed(sessionOf(id));
        await eraseProfile(id);
      }),
    ),
  );
  handle(window, PROFILE_CHANNELS.of, ProfileOfSchema, (application) =>
    profiles.of(numberOf(application)),
  );
  handle(window, PROFILE_CHANNELS.change, ProfileOfSchema, (application) => {
    const id = numberOf(application);
    return runs.keepsTabs(id, () => pages.sending(id)) ?? pages.closes(id);
  });
  handle(window, PROFILE_CHANNELS.give, ProfileGiveSchema, async ({ application, profile }) => {
    const id = numberOf(application);
    let reopen: (() => Promise<void>) | undefined;
    const given = await runs.movesTabs(id, {
      sending: () => pages.sending(id),
      move: async (givesUp) => {
        const moved = await pages.move(id, () => profiles.give(id, profile), givesUp);
        if (typeof moved === "string") return moved;
        reopen = moved;
        return "given";
      },
    });
    await reopen?.();
    return given;
  });
}

/** The profiles as the browser takes them. */
export interface ServedProfiles extends Pick<BrowserProfiles, "of" | "give" | "adds" | "copies"> {
  /** Answers the page's calls for the profiles from now on, whose tabs are `pages`. */
  readonly serve: (pages: ProfilePages) => void;
  /** Looks a host up as the tabs of the profile `id` do, and makes none. */
  readonly resolveIn: (id: string) => Resolve;
}

export interface ProfilesStart {
  readonly window: BrowserWindow;
  readonly workspace: Workspace;
  /** The workspace's folder, which is in ApplyCalm's data folder. */
  readonly folder: string;
  readonly settings: SettingsKeeper;
  readonly text: i18n;
  /** Reports what could not be deleted. */
  readonly failed: (error: unknown) => void;
}

/** The runs, which are served after the browser and before the page can call. */
const served = (runs: Runs | undefined): Runs => {
  if (runs === undefined) throw new Error("The runs are not served yet.");
  return runs;
};

/**
 * The browser's profiles, once those removed before are off the disk, so before any tab opens.
 */
export async function startProfiles(
  { window, workspace, folder, settings, text, failed }: ProfilesStart,
  runs: () => Runs | undefined,
): Promise<ServedProfiles> {
  const foundName = text.t("settings.profiles.found");
  const data = dirname(folder);
  const profiles = await browserProfiles({ data, workspace, settings, foundName, failed });
  return {
    of: profiles.of,
    give: profiles.give,
    adds: profiles.adds,
    copies: profiles.copies,
    resolveIn: (id) => resolverOf(session.fromPartition(partitionOf(id))),
    serve: (pages) =>
      serveProfiles(window, {
        profiles,
        pages,
        runs: {
          betweenTurns: (step) => served(runs()).betweenTurns(step),
          keepsTabs: (application, sending) => served(runs()).keepsTabs(application, sending),
          movesTabs: (application, leaving) => served(runs()).movesTabs(application, leaving),
          keptIn: (tabs) => served(runs()).keptIn(tabs),
          clearsPages: (tabs, clear) => served(runs()).clearsPages(tabs, clear),
        },
      }),
  };
}
