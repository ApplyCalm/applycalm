// What the page sees of a look for jobs (ARCHITECTURE §6.6). A job's address stays here: the page
// names a job by its id alone.
import { ASKS, type listLooks, type lookOf } from "@applycalm/core/job-looks";
import type { Effect } from "effect";
import { type ListedLook, type Look, parseLook } from "../shared/find-jobs.ts";
import type { LookNow, SavedSearch } from "../shared/searches.ts";

type Stored = Effect.Success<ReturnType<typeof lookOf>>;
type Listed = Effect.Success<typeof listLooks>[number];

const siteOf = (address: string | null) => (address === null ? null : new URL(address).host);

/** How a web search for pages ended. */
function searchedNow({ stage, problem }: Pick<Listed, "stage" | "problem">): LookNow {
  if (problem === "noPages" || problem === "noResults") return "noPages";
  return stage === "done" ? "pages" : "cut";
}

type LookEnds = Pick<Listed, "stage" | "problem" | "found" | "compared" | "searched">;

/** What a look does now, or how its last work ended. */
export function nowOf(look: LookEnds): LookNow {
  const { stage, problem, found, compared } = look;
  if (stage === "new") return "ended";
  if (stage === "searching" || stage === "reading") return stage;
  if (stage === "judging") return "comparing";
  if (problem === ASKS) return "asks";
  if (look.searched) return searchedNow(look);
  const gaveJobs = stage === "done" || problem === "noList" || problem === "noProfile";
  if (!gaveJobs) return "cut";
  if (compared !== null) return compared > 0 ? "compared" : "ended";
  return found > 0 ? "found" : "none";
}

/** Whether a reading that gave its jobs stopped before the end of the list, not by the person. */
export const endedEarly = ({
  stage,
  goesOn,
  compared,
  searched,
}: Pick<Listed, "stage" | "goesOn" | "compared" | "searched">): boolean =>
  stage === "done" &&
  compared === null &&
  !searched &&
  (goesOn === "byHand" || goesOn === "away" || goesOn === "signIn" || goesOn === "empty");

export const listedLook = (look: Listed): ListedLook => {
  const { id, name, pageUrl, lookedAt, jobs, fresh, pages } = look;
  const site = siteOf(pageUrl);
  const again = look.read > 0;
  return { id: String(id), name, now: nowOf(look), site, lookedAt, jobs, fresh, again, pages };
};

/** What the sidebar says of a search's look, or null for a search with none. */
export function searchLook(look: Listed | undefined): SavedSearch["look"] {
  if (look === undefined) return null;
  const { jobs, found, compared, pages, endedAt } = look;
  const lookedAt = look.lookedAt ?? look.searchedAt;
  const now = nowOf(look);
  const about = now === "pages" ? pages : (compared ?? found);
  return { now, jobs, about, early: endedEarly(look), lookedAt, endedAt };
}

/** The sites a job is on, each once, by the address it has there. */
function sitesOf({ address, places }: Stored["jobs"][number]) {
  const all = [
    { place: null, site: siteOf(address) ?? "" },
    ...places.map(({ id, address: at }) => ({ place: String(id), site: siteOf(at) ?? "" })),
  ];
  return all.filter(({ site }, at) => all.findIndex((each) => each.site === site) === at);
}

/** The look as the page draws it, with the provider it `asks` a yes for, if any. */
export const shownLook = (look: Stored, asks: Look["provider"]): Look | null => {
  const { pageUrl, id, jobs, pages, problem, ...rest } = look;
  const site = siteOf(pageUrl);
  return parseLook({
    ...rest,
    id: String(id),
    lookedAt: look.searched ? look.searchedAt : look.lookedAt,
    // The provider itself is the question.
    problem: problem === ASKS ? null : problem,
    provider: asks,
    page: pageUrl,
    site,
    elsewhere: jobs.some(({ address }) => siteOf(address) !== site),
    pages: pages.map(({ address, id: page, readAt: _readAt, ...listed }) => ({
      ...listed,
      id: String(page),
      site: siteOf(address),
    })),
    jobs: jobs.map(({ application, cv, places, ...job }) => ({
      ...job,
      sites: sitesOf({ ...job, application, cv, places }),
      id: String(job.id),
      cv: cv === null ? null : String(cv),
      application: application === null ? null : String(application),
    })),
  });
};
