// The browser's profiles in the main process: which one each application's pages open in, and what
// becomes of a profile the person adds, renames, makes the default or removes (ARCHITECTURE §4.1).
// The agent is never told of them.
import { readdir, rm } from "node:fs/promises";
import {
  profileFolder,
  profileOfFolder,
  profilesIn,
} from "@applycalm/browser-engine/browser-profiles";
import { FIRST_PROFILE } from "@applycalm/browser-engine/profile-id";
import {
  addedIn,
  applicationProfiles,
  applicationsAtWork,
  applicationsNamed,
  forgetProfile,
  giveProfile,
  keepDefault,
  type NamedApplication,
} from "@applycalm/core/application-profiles";
import type { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { defaultProfile, profileOr, profilesOf } from "../shared/browser-profiles.ts";
import type { Settings } from "../shared/settings.ts";
import { isHeld, isMissing } from "./file-errors.ts";
import {
  withDefault,
  withFound,
  withName,
  withoutGone,
  withoutProfile,
  withProfile,
} from "./profile-settings.ts";
import type { SettingsKeeper } from "./settings-store.ts";
import type { Workspace } from "./workspace.ts";

interface ProfilesOptions {
  /** ApplyCalm's data folder, which holds the folder of each profile. */
  readonly data: string;
  readonly workspace: Workspace;
  readonly settings: Pick<SettingsKeeper, "current" | "edit">;
  /** The name of a profile found on the disk that the settings do not have. */
  readonly foundName: string;
  /** Reports what could not be deleted. The next start tries again. */
  readonly failed: (error: unknown) => void;
}

/** An application by its number and what the person calls it, if anything yet. */
export interface InProfile {
  readonly application: string;
  readonly name: string | null;
}

/**
 * Runs `adding`, which makes an application, and gives that one the profile of the page of the
 * application `from` or the profile it names, or with none that the person gave the next new one.
 */
export type AddsApplication = <E>(
  adding: Effect.Effect<number, E, SqlClient.SqlClient>,
  from?: number | { readonly profile: string },
) => Promise<number>;

export type CopiesApplication = <E>(
  copying: Effect.Effect<number, E, SqlClient.SqlClient>,
  from: number,
) => Promise<number>;

export interface BrowserProfiles {
  /** The profile the pages of `application` open in, or, with none, those of a new one. */
  readonly of: (application: number | undefined) => string;
  /**
   * Gives `application`, or with none the next new one, the profile `profile`. Answers with what
   * takes that back.
   */
  readonly give: (application: number | undefined, profile: string) => Promise<() => Promise<void>>;
  /** Both are kept, or neither, so a try that failed leaves the pick for the next one. */
  readonly adds: AddsApplication;
  /** Runs `copying`, which makes a copy of the application `from` and keeps its profile with it. */
  readonly copies: CopiesApplication;
  readonly add: (name: string) => Promise<Settings>;
  readonly rename: (profile: { readonly id: string; readonly name: string }) => Promise<Settings>;
  /**
   * Makes `id` the default. Every application there is stays in the profile it is in, and so do
   * the pick for the next new one and, while a page `isOpen` on New application, that page.
   */
  readonly choose: (id: string, isOpen: boolean) => Promise<Settings>;
  /** Fails where the profile `id` is not in the settings, as one the person removed is not. */
  readonly needs: (id: string) => void;
  /** The applications at work in the profile `id`. */
  readonly atWork: (id: string) => Promise<readonly InProfile[]>;
  /** The applications `ids`, at work or not. */
  readonly named: (ids: readonly number[]) => Promise<readonly InProfile[]>;
  /**
   * Takes the profile `id` out of the settings, and its applications to the default one, then
   * deletes what `erase` and its folder hold. Answers "busy" while an application at work uses it.
   */
  readonly remove: (id: string, erase: () => Promise<void>) => Promise<Settings | "busy">;
}

const removed = (data: string, id: string, maxRetries = 3) =>
  rm(profileFolder(data, id), { recursive: true, force: true, maxRetries });

/**
 * Deletes the folder of a profile the person just removed, whose sites' data is erased. On Windows
 * it stays for the next start (`settle`), as Chromium has files in it open until the app ends.
 */
async function deletes(data: string, id: string): Promise<void> {
  if (process.platform !== "win32") return removed(data, id);
  try {
    await removed(data, id, 0);
  } catch (error) {
    if (!isHeld(error)) throw error;
  }
}

/** The profiles besides the first that have a folder in `data`. */
async function foundIn(data: string): Promise<string[]> {
  try {
    const folders = await readdir(profilesIn(data));
    return folders.flatMap((folder) => {
      const id = profileOfFolder(folder);
      return id === undefined || id === FIRST_PROFILE ? [] : [id];
    });
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

/**
 * Deletes the folders of the profiles removed before, which no session uses yet, and names each
 * profile the settings lost.
 */
async function settle({ data, settings, foundName, failed }: ProfilesOptions): Promise<void> {
  const deleted: string[] = [];
  for (const id of settings.current().goneBrowserProfiles ?? []) {
    try {
      await removed(data, id);
      deleted.push(id);
    } catch (error) {
      failed(error);
    }
  }
  const found = await foundIn(data);
  await settings.edit((current) => withFound(withoutGone(current, deleted), found, foundName));
}

const nameOf = ({ name, company, roleTitle }: NamedApplication): string | null => {
  const job = [roleTitle, company].filter((part) => part !== null).join(", ");
  return name ?? (job === "" ? null : job);
};

const asNamed = (application: NamedApplication): InProfile => ({
  application: String(application.id),
  name: nameOf(application),
});

/** What the person gave the next new application, until one begins. */
function nextPick() {
  let pick: string | undefined;
  let picks = 0;
  /** Puts `profile` there, and gives what puts the one before back while no newer one is there. */
  const put = (profile: string | undefined): (() => void) => {
    const [before, at] = [pick, (picks += 1)];
    pick = profile;
    return () => {
      if (picks === at) pick = before;
    };
  };
  return { now: () => pick, put };
}

interface AddsWith extends Pick<BrowserProfiles, "of"> {
  readonly next: ReturnType<typeof nextPick>;
  readonly kept: (application: number, profile: string) => void;
}

/** Adds an application with the profile picked for it, or with that of the one it comes from. */
function addsWith(
  { workspace, settings }: ProfilesOptions,
  { of, next, kept }: AddsWith,
): AddsApplication {
  return async (adding, from) => {
    if (from === undefined && next.now() === undefined) return workspace(adding);
    const profile =
      typeof from === "object" ? profileOr(settings.current(), from.profile) : of(from);
    // Taken at once, so another that begins meanwhile finds no pick.
    const back = from === undefined ? next.put(undefined) : undefined;
    try {
      const application = await workspace(addedIn(profile, adding));
      kept(application, profile);
      return application;
    } catch (error) {
      // The person may have removed that profile meanwhile.
      if (profileOr(settings.current(), profile) === profile) back?.();
      throw error;
    }
  };
}

/** Makes a copy, whose profile the store keeps with it. */
const copiesWith =
  (workspace: Workspace, { of, kept }: Omit<AddsWith, "next">): CopiesApplication =>
  async (copying, from) => {
    const made = await workspace(copying);
    kept(made, of(from));
    return made;
  };

/** The applications of a profile, or those asked for, by name. */
const namesWith = (
  workspace: Workspace,
  of: BrowserProfiles["of"],
): Pick<BrowserProfiles, "atWork" | "named"> => ({
  atWork: async (id) =>
    (await workspace(applicationsAtWork))
      .filter((application) => of(application.id) === id)
      .map(asNamed),
  named: async (ids) => (await workspace(applicationsNamed(ids))).map(asNamed),
});

const needsIn =
  ({ current }: Pick<ProfilesOptions["settings"], "current">): BrowserProfiles["needs"] =>
  (id) => {
    if (profileOr(current(), id) !== id) throw new Error("There is no such browser profile.");
  };

/** The profiles of the settings, once those removed before are off the disk. */
export async function browserProfiles(options: ProfilesOptions): Promise<BrowserProfiles> {
  const { data, workspace, settings, failed } = options;
  await settle(options);
  let own = await workspace(applicationProfiles);
  const next = nextPick();
  const changed = async () => {
    own = await workspace(applicationProfiles);
  };
  const of = (application: number | undefined) =>
    profileOr(settings.current(), application === undefined ? next.now() : own.get(application));
  const kept = (application: number, profile: string) => void own.set(application, profile);
  const { atWork, named } = namesWith(workspace, of);
  const needs = needsIn(settings);
  return {
    of,
    needs,
    atWork,
    named,
    give: async (application, profile) => {
      needs(profile);
      if (application === undefined) {
        const back = next.put(profile);
        return () => Promise.resolve(back());
      }
      const before = of(application);
      const gives = async (to: string) => {
        await workspace(giveProfile(application, to));
        await changed();
      };
      await gives(profile);
      return () => gives(before);
    },
    adds: addsWith(options, { of, next, kept }),
    copies: copiesWith(workspace, { of, kept }),
    add: (name) => settings.edit((current) => withProfile(current, name)),
    rename: (profile) => settings.edit((current) => withName(current, profile)),
    choose: async (id, isOpen) => {
      const before = defaultProfile(settings.current());
      const known = profilesOf(settings.current()).map((profile) => profile.id);
      await workspace(keepDefault(before, known));
      await changed();
      const back = isOpen && next.now() === undefined ? next.put(before) : undefined;
      try {
        return await settings.edit((current) => withDefault(current, id));
      } catch (error) {
        back?.();
        throw error;
      }
    },
    remove: async (id, erase) => {
      if ((await atWork(id)).length > 0) return "busy";
      const saved = await settings.edit((current) => withoutProfile(current, id));
      // The page open on New application goes with it, so the next new one follows the default.
      if (next.now() === id) next.put(undefined);
      // It is gone for the person now. What fails here is reported, and the next start ends it.
      const steps = [() => workspace(forgetProfile(id)), changed, erase, () => deletes(data, id)];
      for (const step of steps) await step().catch(failed);
      return saved;
    },
  };
}
