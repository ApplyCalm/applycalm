// What the page sees of a look for jobs (ARCHITECTURE §6.6). A job's address stays here: the page
// names a job by its id alone.
import type { listLooks, lookOf } from "@applycalm/core/job-looks";
import type { Effect } from "effect";
import { type ListedLook, type Look, parseLook } from "../shared/find-jobs.ts";
import type { SavedSearch } from "../shared/searches.ts";

type Stored = Effect.Success<ReturnType<typeof lookOf>>;
type Listed = Effect.Success<typeof listLooks>[number];

const siteOf = (address: string | null) => (address === null ? null : new URL(address).host);

export const listedLook = ({ id, name, stage, pageUrl, lookedAt, jobs }: Listed): ListedLook => ({
  id: String(id),
  name,
  stage,
  site: siteOf(pageUrl),
  lookedAt,
  jobs,
});

/** What the sidebar says of a search's look, or null for a search with none. */
export function searchLook(look: Listed | undefined): SavedSearch["look"] {
  if (look === undefined) return null;
  const { stage, jobs, lookedAt } = look;
  const at = { reading: "reading", judging: "comparing", failed: "cut", stopped: "cut" } as const;
  const now = stage === "new" || stage === "done" ? "ended" : at[stage];
  return { now, jobs, lookedAt };
}

/** The look as the page draws it, with the provider it `asks` a yes for, if any. */
export const shownLook = (look: Stored, asks: Look["provider"]): Look | null => {
  const { pageUrl, id, jobs, ...rest } = look;
  const site = siteOf(pageUrl);
  return parseLook({
    ...rest,
    id: String(id),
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
