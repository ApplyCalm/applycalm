// What the page sees of a look for jobs (ARCHITECTURE §6.6). A job's address stays here: the page
// names a job by its id alone.
import { ASKS, type listLooks, type lookOf } from "@applycalm/core/job-looks";
import type { Effect } from "effect";
import { listedStatus } from "./listed-status.ts";
import { type ListedLook, type Look, parseLook } from "../shared/find-jobs.ts";
import type { FollowState } from "../shared/scout.ts";
import type { LookNow, SavedSearch } from "../shared/searches.ts";

type Stored = Effect.Success<ReturnType<typeof lookOf>>;
type Listed = Effect.Success<typeof listLooks>[number];

const siteOf = (address: string | null) => (address === null ? null : new URL(address).host);

/** How a web search for pages ended. */
function searchedNow({ stage, problem }: Pick<Listed, "stage" | "problem">): LookNow {
  if (problem === "noPages" || problem === "noResults") return "noPages";
  return stage === "done" ? "pages" : "cut";
}

type LookEnds = Pick<Listed, "stage" | "problem" | "found" | "compared" | "searched" | "goesOn">;

/** What a look does now, or how its last work ended. */
export function nowOf(look: LookEnds): LookNow {
  const { stage, problem, found, compared } = look;
  if (stage === "new") return "ended";
  // Once the list was left, the AI only sorts what was read before.
  if (stage === "reading" && look.goesOn !== null && look.goesOn !== "more") return "comparing";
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
  const { id, name, pageUrl, lookedAt, jobs, fresh, pages, read, missed } = look;
  const site = siteOf(pageUrl);
  const counts = { jobs, fresh, pages, read, missed };
  const early = endedEarly(look) || (look.stage === "done" && look.goesOn === "taken");
  const { follows } = look;
  return { id: String(id), name, now: nowOf(look), early, site, lookedAt, follows, ...counts };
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
function sitesOf({ address, places }: Pick<Stored["jobs"][number], "address" | "places">) {
  const all = [
    { place: null, site: siteOf(address) ?? "" },
    ...places.map(({ id, address: at }) => ({ place: String(id), site: siteOf(at) ?? "" })),
  ];
  return all.filter(({ site }, at) => all.findIndex((each) => each.site === site) === at);
}

/**
 * The look as the page draws it, with the provider it `asks` a yes for, if any. `employerAt` tells
 * whether the employer at the addresses of a job can be followed, or is.
 */
export const shownLook = (
  look: Stored,
  asks: Look["provider"],
  employerAt: (addresses: readonly string[]) => FollowState,
): Look | null => {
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
    pages: pages.map(({ address, id: page, ...listed }) => ({
      id: String(page),
      site: siteOf(address),
      title: listed.title,
      why: listed.why,
      jobs: listed.jobs,
      last: listed.last,
      signIn: listed.signIn,
      own: listed.own,
      trouble: listed.trouble,
      goesOn: listed.goesOn,
      inLook: listed.inLook,
    })),
    jobs: jobs.map(({ application, came, cv, places, ...job }) => ({
      ...job,
      came: came && listedStatus(came),
      sites: sitesOf({ address: job.address, places }),
      employer: employerAt([job.address, ...places.map(({ address }) => address)]),
      id: String(job.id),
      cv: cv === null ? null : String(cv),
      application: application === null ? null : String(application),
    })),
  });
};
