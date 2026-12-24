// The browser's profiles, each with sign-ins of its own, so a person can keep two accounts of one
// site apart (ARCHITECTURE §4.1). settings.json names them, and a folder of each holds its sign-ins.
import { FIRST_PROFILE, isMadeProfile, isProfileId } from "@applycalm/browser-engine/profile-id";
import { Schema } from "effect";

/** The most profiles besides the first. Each keeps a cache of its own on the disk. */
export const MOST_PROFILES = 19;
export const PROFILE_NAME_MAX = 40;

export const ProfileIdSchema = Schema.String.check(Schema.makeFilter(isProfileId));
/** A profile the person added, the only kind Remove takes. */
export const MadeProfileSchema = Schema.String.check(Schema.makeFilter(isMadeProfile));
export const ProfileName = Schema.String.check(
  Schema.isMaxLength(PROFILE_NAME_MAX),
  Schema.isPattern(/^[^\0\r\n]*\S[^\0\r\n]*$/),
);

export const ProfileSchema = Schema.Struct({ id: ProfileIdSchema, name: ProfileName });

/** What settings.json keeps of the profiles. */
export const browserProfileFields = {
  /** Every profile but the first, in the order added, and the first once the person named it. */
  browserProfiles: Schema.optionalKey(
    Schema.Array(ProfileSchema).check(Schema.isMaxLength(MOST_PROFILES + 1)),
  ),
  /** The profile a new application's pages open in. Omitted, the first. */
  browserProfile: Schema.optionalKey(ProfileIdSchema),
  /** The profiles removed whose folder the next start still has to delete. */
  goneBrowserProfiles: Schema.optionalKey(Schema.Array(MadeProfileSchema)),
};
const Kept = Schema.Struct(browserProfileFields);
/** The settings, as far as they are of the profiles. */
export type KeptProfiles = typeof Kept.Type;

/** The part of `settings` that is of the profiles, which no other change touches. */
export const keptProfiles = (settings: KeptProfiles): KeptProfiles => {
  const { browserProfiles, browserProfile, goneBrowserProfiles } = settings;
  return {
    ...(browserProfiles === undefined ? {} : { browserProfiles }),
    ...(browserProfile === undefined ? {} : { browserProfile }),
    ...(goneBrowserProfiles === undefined ? {} : { goneBrowserProfiles }),
  };
};

/** A profile. The first has no name until the person gives it one. */
export interface BrowserProfile {
  readonly id: string;
  readonly name?: string | undefined;
}

/** Every profile, the first one before the others. */
export function profilesOf({ browserProfiles = [] }: KeptProfiles): readonly BrowserProfile[] {
  const named = browserProfiles.find(({ id }) => id === FIRST_PROFILE)?.name;
  const others = browserProfiles.filter(({ id }) => id !== FIRST_PROFILE);
  return [{ id: FIRST_PROFILE, name: named }, ...others];
}

/** `id` while there is such a profile, or else the default one. */
export function profileOr(settings: KeptProfiles, id: string | undefined): string {
  const has = (one: string | undefined) => profilesOf(settings).some((known) => known.id === one);
  if (id !== undefined && has(id)) return id;
  const { browserProfile } = settings;
  return browserProfile !== undefined && has(browserProfile) ? browserProfile : FIRST_PROFILE;
}

/** The profile a new application's pages open in. */
export const defaultProfile = (settings: KeptProfiles): string => profileOr(settings, undefined);
