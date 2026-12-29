// What the page asks of the browser's profiles (browser-profiles.ts), and what it is told.
import { Schema } from "effect";
import { ProfileIdSchema, ProfileName, type ProfileSchema } from "./browser-profiles.ts";
import { ApplicationIdSchema } from "./job.ts";
import { type Settings, SettingsSchema } from "./settings.ts";

export const ProfileAddSchema = Schema.Struct({ name: ProfileName });
/** An application, or the next new one with none. */
export const ProfileOfSchema = Schema.NullOr(ApplicationIdSchema);
export const ProfileGiveSchema = Schema.Struct({
  application: ProfileOfSchema,
  profile: ProfileIdSchema,
});

const AtWorkSchema = Schema.Struct({
  application: ApplicationIdSchema,
  /** What the person calls it, or nothing while its job has no name yet. */
  name: Schema.NullOr(Schema.String),
});

/**
 * What keeps an application in its profile: a turn at work, a form that waits for the person's
 * Send it, or one they sent that its site has not answered yet.
 */
const ProfileKeptSchema = Schema.Literals(["working", "held", "sending"]);
export type ProfileKept = typeof ProfileKeptSchema.Type;

/** What keeps the pages of a profile open, so Clear data waits. */
const ProfileKeepsSchema = Schema.Array(
  Schema.Struct({
    /** None for a page that is no application's yet. */
    application: ProfileOfSchema,
    name: Schema.NullOr(Schema.String),
    why: ProfileKeptSchema,
  }),
);
export type ProfileKeeps = typeof ProfileKeepsSchema.Type;
export const parseProfileKeeps = Schema.decodeUnknownSync(ProfileKeepsSchema);

/** What Clear data or Remove would take from a profile, or with it. */
const ProfileUseSchema = Schema.Struct({
  /** The sites with something saved there, as a sign-in is, by name. */
  sites: Schema.Array(Schema.String),
  /** The applications at work in it. While there is one, the profile stays. */
  atWork: Schema.Array(AtWorkSchema),
  /** What keeps its pages open now. While anything does, its data stays. */
  keeps: ProfileKeepsSchema,
});
export type ProfileUse = typeof ProfileUseSchema.Type;
export const parseProfileUse = Schema.decodeUnknownSync(ProfileUseSchema);

/** What a change of an application's profile does to its open pages. */
const ProfileClosesSchema = Schema.Struct({
  /** How many pages close. */
  pages: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  /** Whether others close than the page the person looks at. */
  others: Schema.Boolean,
  /**
   * What opens in the other profile: that page "again", or, where it answers a form, the one
   * "before" it, or nothing in place of that "answer". "none" says there is nothing to open.
   */
  opens: Schema.Literals(["again", "before", "answer", "none"]),
});
export type ProfileCloses = typeof ProfileClosesSchema.Type;
const ProfileChangeSchema = Schema.Union([ProfileKeptSchema, ProfileClosesSchema]);
export type ProfileChange = typeof ProfileChangeSchema.Type;
export const parseProfileChange = Schema.decodeUnknownSync(ProfileChangeSchema);

/** How the change of an application's profile went, or what kept it as it is. */
const ProfileGivenSchema = Schema.Union([Schema.Literal("given"), ProfileKeptSchema]);
export type ProfileGiven = typeof ProfileGivenSchema.Type;
export const parseProfileGiven = Schema.decodeUnknownSync(ProfileGivenSchema);
export const parseProfileId = Schema.decodeUnknownSync(ProfileIdSchema);

/** The settings without the profile, or that an application at work keeps it. */
export const parseProfileRemoved = Schema.decodeUnknownSync(
  Schema.Union([SettingsSchema, Schema.Literal("busy")]),
);

/** The IPC channels of the browser's profiles. bridge.ts holds the others. */
export const PROFILE_CHANNELS = {
  add: "browser-profiles:add",
  rename: "browser-profiles:rename",
  choose: "browser-profiles:choose",
  use: "browser-profiles:use",
  clear: "browser-profiles:clear",
  remove: "browser-profiles:remove",
  of: "browser-profiles:of",
  change: "browser-profiles:change",
  give: "browser-profiles:give",
} as const;

/** The page's calls for the profiles, beside the others of the bridge. */
export interface ProfilesBridge {
  readonly addBrowserProfile: (name: string) => Promise<Settings>;
  readonly renameBrowserProfile: (profile: typeof ProfileSchema.Type) => Promise<Settings>;
  /** Makes a profile the one new applications open in. The others stay where they are. */
  readonly chooseBrowserProfile: (id: string) => Promise<Settings>;
  /** What Clear data or Remove would take, and what keeps it. */
  readonly getProfileUse: (id: string) => Promise<ProfileUse>;
  /**
   * Closes the profile's pages and deletes all that sites saved in it. Answers with what kept it
   * from doing either, or with nothing once it is done.
   */
  readonly clearBrowserProfile: (id: string) => Promise<ProfileKeeps>;
  readonly removeBrowserProfile: (id: string) => Promise<Settings | "busy">;
  /** The profile the pages of `application` open in, or, with none, those of a new one. */
  readonly getProfileOf: (application: string | null) => Promise<string>;
  /** What keeps an application, or a new one's page, in its profile now, or what a change closes. */
  readonly getProfileChange: (application: string | null) => Promise<ProfileChange>;
  /** Gives an application, or the next new one, another profile, and opens its page again there. */
  readonly giveProfile: (given: typeof ProfileGiveSchema.Type) => Promise<ProfileGiven>;
}
