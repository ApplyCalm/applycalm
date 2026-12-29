// The marks of the parts of the profile as a phone shows them, which each change from there names, so
// that nothing is saved over a change the person has not seen (ARCHITECTURE §8). A CV has its own
// (cv-seen.ts). Compare them in the transaction of the change.
import { createHash } from "node:crypto";
import type { StoredCv } from "./cvs.ts";
import { preferencesOf } from "./preferences.ts";
import type { StoredEntry, StoredProfile } from "./profile.ts";

const markOf = (seen: unknown): string =>
  createHash("sha256").update(JSON.stringify(seen)).digest("hex");

/** The mark of the contact facts, also of none. */
export const contactSeen = (profile: StoredProfile | undefined): string =>
  markOf([
    "contact",
    profile && [
      profile.fullName,
      profile.headline,
      profile.email,
      profile.phone,
      profile.location,
      profile.notice,
      profile.links,
      profile.workAuthorization,
      profile.languages,
    ],
  ]);

/** The mark of what the person looks for, also of nothing. */
export const preferencesSeen = (profile: StoredProfile | undefined): string => {
  const given = profile && preferencesOf(profile.preferences);
  const { low, high, currency, per } = given?.salary ?? {};
  return markOf([
    "preferences",
    given && [given.roles, given.places, given.remote, low, high, currency, per],
  ]);
};

/** The mark of all that the set-up's Preferences show. */
export const setupSeen = (profile: StoredProfile | undefined): string =>
  markOf(["setup", contactSeen(profile), preferencesSeen(profile)]);

const said = (row: StoredEntry) => [
  row.id,
  row.type,
  row.org,
  row.title,
  row.startDate,
  row.endDate,
  row.bullets,
  row.skills,
  row.useInCvs,
  row.roleId,
];

/** The mark of one job, entry, study or certification. */
export const rowSeen = (row: StoredEntry): string => markOf(["row", said(row)]);

/** What a removal of a row takes with it. */
export interface Goes {
  readonly row: StoredEntry;
  /** The entries under it, when it is a job. */
  readonly under: readonly StoredEntry[];
  /** The CVs that show it or one of those entries, always in one order. */
  readonly cvs: readonly StoredCv[];
}

/** What goes with `row`, of all the `rows` of the profile and the person's `cvs`. */
export function goesWith(
  row: StoredEntry,
  rows: readonly StoredEntry[],
  cvs: readonly StoredCv[],
): Goes {
  const under = rows.filter((other) => other.roleId === row.id);
  const gone = new Set([row, ...under].map(({ id }) => id));
  const losing = cvs.filter((cv) => cv.entryIds.some((id) => gone.has(id)));
  return { row, under, cvs: losing.toSorted((one, other) => one.id - other.id) };
}

/** The mark of a removal, which covers all that the question before it names. */
export const removalSeen = ({ row, under, cvs }: Goes): string =>
  markOf(["removal", said(row), under.map(said), cvs.map(({ id, name }) => [id, name])]);
