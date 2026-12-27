// What the page sees of a look for jobs (ARCHITECTURE §6.6). A job's address stays here: the page
// names a job by its id alone.
import { ASKS, type listLooks, type lookOf } from "@applycalm/core/job-looks";
import type { Effect } from "effect";
import { type ListedLook, type Look, parseLook } from "../shared/find-jobs.ts";
import type { LookNow, SavedSearch } from "../shared/searches.ts";

type Stored = Effect.Success<ReturnType<typeof lookOf>>;
type Listed = Effect.Success<typeof listLooks>[number];

const siteOf = (address: string | null) => (address === null ? null : new URL(address).host);

/** What a look does now, or how its last work ended. */
export function nowOf(look: Pick<Listed, "stage" | "problem" | "found" | "compared">): LookNow {
  const { stage, problem, found, compared } = look;
  if (stage === "new") return "ended";
  if (stage === "reading") return "reading";
  if (stage === "judging") return "comparing";
  if (problem === ASKS) return "asks";
  const gaveJobs = stage === "done" || problem === "noList" || problem === "noProfile";
  if (!gaveJobs) return "cut";
  if (compared !== null) return compared > 0 ? "compared" : "ended";
  return found > 0 ? "found" : "none";
}

export const listedLook = (look: Listed): ListedLook => {
  const { id, name, pageUrl, lookedAt, jobs } = look;
  return { id: String(id), name, now: nowOf(look), site: siteOf(pageUrl), lookedAt, jobs };
};

/** What the sidebar says of a search's look, or null for a search with none. */
export function searchLook(look: Listed | undefined): SavedSearch["look"] {
  if (look === undefined) return null;
  const { jobs, found, compared, lookedAt, endedAt } = look;
  return { now: nowOf(look), jobs, about: compared ?? found, lookedAt, endedAt };
}

/** The look as the page draws it, with the provider it `asks` a yes for, if any. */
export const shownLook = (look: Stored, asks: Look["provider"]): Look | null => {
  const { pageUrl, id, jobs, problem, ...rest } = look;
  const site = siteOf(pageUrl);
  return parseLook({
    ...rest,
    id: String(id),
    // The provider itself is the question.
    problem: problem === ASKS ? null : problem,
    provider: asks,
    page: pageUrl,
    site,
    elsewhere: jobs.some(({ address }) => siteOf(address) !== site),
    jobs: jobs.map(({ application, cv, ...job }) => ({
      ...job,
      id: String(job.id),
      cv: cv === null ? null : String(cv),
      application: application === null ? null : String(application),
    })),
  });
};
