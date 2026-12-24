// The mark of what a CV says, which tells whether it changed since the person let their own file go
// to employers (ARCHITECTURE §7). It is made of what is stored, so a new build that prints a CV in
// another way changes no mark.
import { createHash } from "node:crypto";
import { Effect } from "effect";
import { CvNotFound, everyCv } from "./cvs.ts";
import { listEntries, loadProfile, type Profile, type StoredEntry } from "./profile.ts";

const said = ({ type, org, title, startDate, endDate, bullets, skills }: StoredEntry) => [
  type,
  org,
  title,
  startDate,
  endDate,
  bullets,
  skills,
];

/** The contact facts a CV prints under the person's name, but for their links. */
export const factsOf = (profile: Profile | undefined) => [
  profile?.fullName,
  profile?.email,
  profile?.phone,
  profile?.location,
];

/**
 * The mark of CV `id` as it is now: its own words and template, the person's contact facts, and each
 * entry it shows with the job that entry is under. Its name is the person's label. `held` are the
 * entries its own file holds, which count too: the file may hold one the CV does not show.
 */
export const cvMark = (id: number, held: readonly number[]) =>
  Effect.gen(function* () {
    const cv = (yield* everyCv).find((one) => one.id === id);
    if (cv === undefined) return yield* new CvNotFound({ id });
    const profile = yield* loadProfile;
    const entries = new Map((yield* listEntries).map((entry) => [entry.id, entry]));
    const wordsOf = (entryId: number) => {
      const entry = entries.get(entryId);
      const job = entry?.roleId ? entries.get(entry.roleId) : undefined;
      return [entry && said(entry), job && said(job)];
    };
    const shown = cv.entryIds.map(wordsOf);
    const inFile = held.map((entryId) => [entries.get(entryId)?.useInCvs, ...wordsOf(entryId)]);
    const { language, title, summary, template, skillOrder } = cv;
    const contact = [...factsOf(profile), profile?.links];
    const content = [language, title, summary, template, skillOrder, contact, shown, inFile];
    return createHash("sha256").update(JSON.stringify(content)).digest("hex");
  });
