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
  type AtWork,
  forgetProfile,
  giveProfile,
  keepDefault,
} from "@applycalm/core/application-profiles";
import type { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { defaultProfile, profileOr, profilesOf } from "../shared/browser-profiles.ts";
import type { Settings } from "../shared/settings.ts";
import { isMissing } from "./file-errors.ts";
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

/** An application in a profile, by its number and what the person calls it, if anything yet. */
interface InProfile {
  readonly application: string;
  readonly name: string | null;
}

/**
 * Runs `adding`, which makes an application, and gives that one the profile of the page of the
 * application `from`, or with none the profile the person gave the next new one.
 */
export type AddsApplication = <E>(
  adding: Effect.Effect<number, E, SqlClient.SqlClient>,
  from?: number,
) => Promise<number>;

export interface BrowserProfiles {
  /** The profile the pages of `application` open in, or, with none, those of a new one. */
  readonly of: (application: number | undefined) => string;
  /** Gives `application`, or with none the next new one, the profile `profile`. */
  readonly give: (application: number | undefined, profile: string) => Promise<void>;
  /** Both are kept, or neither, so a try that failed leaves the pick for the next one. */
  readonly adds: AddsApplication;
  readonly add: (name: string) => Promise<Settings>;
  readonly rename: (profile: { readonly id: string; readonly name: string }) => Promise<Settings>;
  /**
   * Makes `id` the default. Every application there is stays in the profile it is in, and so do
   * the pick for the next new one and, while a page `isOpen` on New application, that page.
   */
  readonly choose: (id: string, isOpen: boolean) => Promise<Settings>;
  /** The applications at work in the profile `id`. */
  readonly atWork: (id: string) => Promise<readonly InProfile[]>;
  /**
   * Takes the profile `id` out of the settings, and its applications to the default one, then
   * deletes what `erase` and its folder hold. Answers "busy" while an application at work uses it.
   */
  readonly remove: (id: string, erase: () => Promise<void>) => Promise<Settings | "busy">;
}

const removed = (data: string, id: string) =>
  rm(profileFolder(data, id), { recursive: true, force: true, maxRetries: 3 });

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

const nameOf = ({ name, company, roleTitle }: AtWork): string | null => {
  const job = [roleTitle, company].filter((part) => part !== null).join(", ");
  return name ?? (job === "" ? null : job);
};

/** The profiles of the settings, once those removed before are off the disk. */
export async function browserProfiles(options: ProfilesOptions): Promise<BrowserProfiles> {
  const { data, workspace, settings, failed } = options;
  await settle(options);
  let own = await workspace(applicationProfiles);
  /** What the person gave the next new application, until there is one. */
  let next: string | undefined;
  const changed = async () => {
    own = await workspace(applicationProfiles);
  };
  const of = (application: number | undefined) =>
    profileOr(settings.current(), application === undefined ? next : own.get(application));
  const atWork = async (id: string) =>
    (await workspace(applicationsAtWork))
      .filter((application) => of(application.id) === id)
      .map((application) => ({ application: String(application.id), name: nameOf(application) }));
  return {
    of,
    atWork,
    give: async (application, profile) => {
      if (profileOr(settings.current(), profile) !== profile)
        throw new Error("There is no such browser profile.");
      if (application === undefined) next = profile;
      else await workspace(giveProfile(application, profile));
      await changed();
    },
    adds: async (adding, from) => {
      const pick = next;
      if (from === undefined && pick === undefined) return workspace(adding);
      const profile = of(from);
      const application = await workspace(addedIn(profile, adding));
      own.set(application, profile);
      // The person may have picked another for the next one meanwhile.
      if (from === undefined && next === pick) next = undefined;
      return application;
    },
    add: (name) => settings.edit((current) => withProfile(current, name)),
    rename: (profile) => settings.edit((current) => withName(current, profile)),
    choose: async (id, isOpen) => {
      const before = defaultProfile(settings.current());
      const known = profilesOf(settings.current()).map((profile) => profile.id);
      await workspace(keepDefault(before, known));
      await changed();
      const pick = next;
      if (isOpen) next ??= before;
      try {
        return await settings.edit((current) => withDefault(current, id));
      } catch (error) {
        next = pick;
        throw error;
      }
    },
    remove: async (id, erase) => {
      if ((await atWork(id)).length > 0) return "busy";
      const saved = await settings.edit((current) => withoutProfile(current, id));
      // It is gone for the person now. What fails here is reported, and the next start ends it.
      const steps = [() => workspace(forgetProfile(id)), changed, erase, () => removed(data, id)];
      for (const step of steps) await step().catch(failed);
      return saved;
    },
  };
}
