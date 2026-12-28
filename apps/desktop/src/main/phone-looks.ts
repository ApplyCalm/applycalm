// The person's searches for jobs as a phone gets them (ARCHITECTURE §8): the jobs in their groups with
// the lines its screen shows, and the address of each. The words of a posting, the quotes the lines
// stand on and what the profile says stay here.
import { type Filter, type Grouped, groupOf, whyLeftOut } from "@applycalm/core/job-groups";
import { ASKS, type lookOf } from "@applycalm/core/job-looks";
import {
  JOBS_ON_PHONE,
  type NewJobs,
  type PhoneFound,
  type PhoneLook,
  type PhoneLooks,
} from "@applycalm/core/phone-link/find-jobs";
import type { Effect } from "effect";
import type { ListedLook } from "../shared/find-jobs.ts";
import { lookedAgain, roundOf, waitsIn } from "../shared/look-round.ts";
import { opensAt } from "./find-again.ts";
import { nowOf } from "./find-view.ts";
import { listedStatus } from "./listed-status.ts";

type Stored = Effect.Success<ReturnType<typeof lookOf>>;
type StoredJob = Stored["jobs"][number];
type Group = PhoneFound["group"];

const hostOf = (address: string): string => URL.parse(address)?.host ?? "";

/** Every search as a row, less what a phone shows nowhere. */
export const phoneLooks = (looks: readonly ListedLook[]): PhoneLooks => ({
  looks: looks.map(({ early, follows: _follows, ...look }) => ({
    ...look,
    ...(early ? { early } : {}),
  })),
});

/** The searches with jobs the person has not seen. One a look is at work on is still to come. */
export const newJobsIn = (looks: readonly ListedLook[]): (typeof NewJobs.Type)["fresh"] =>
  looks
    .filter(({ fresh, now }) => fresh > 0 && !["searching", "reading", "comparing"].includes(now))
    .map(({ id, name, fresh, lookedAt }) => ({ search: id, name, count: fresh, lookedAt }));

/** Each address of a job, once for each site. */
function sitesOf({ address, places }: StoredJob): PhoneFound["sites"] {
  const all = [address, ...places.map((place) => place.address)].map((at) => ({
    site: hostOf(at),
    address: at,
  }));
  return all.filter(({ site }, at) => all.findIndex((each) => each.site === site) === at);
}

const groupIn = ({ verdict }: StoredJob, { group }: Grouped): Group =>
  group === "look" && verdict === null ? "open" : group;

function foundJob(job: StoredJob, at: Grouped): PhoneFound {
  const { title, company, place, pay, fits, gap, cv, application, came, no, fresh } = job;
  return {
    id: String(job.id),
    title,
    company,
    place,
    pay,
    group: groupIn(job, at),
    ...(at.group === "out" ? { why: whyLeftOut(job, at.because) } : {}),
    missing: at.group === "look" ? at.missing : [],
    fits: fits && fits.text,
    gap: gap && gap.text,
    cv: cv === null ? null : String(cv),
    application: application === null ? null : String(application),
    came: came && listedStatus(came),
    no,
    fresh,
    sites: sitesOf(job),
  };
}

const ORDER: readonly Group[] = ["good", "look", "open", "out"];

/** The jobs group by group, and in each the new ones first, as the desktop's list has them. Where
 * there are more than a phone gets, the old ones go first. */
function sorted({ jobs, wishes, filters }: Stored) {
  const all = jobs.map((job) => foundJob(job, groupOf(job, wishes, filters)));
  const inGroup = (group: Group) =>
    all
      .filter((job) => job.group === group)
      .toSorted((one, other) => Number(other.fresh) - Number(one.fresh));
  const groups = ORDER.map(inGroup);
  const [good = 0, look = 0, open = 0, out = 0] = groups.map(({ length }) => length);
  const shown = groups.flat();
  const kept = new Set(
    shown.toSorted((one, other) => Number(other.fresh) - Number(one.fresh)).slice(0, JOBS_ON_PHONE),
  );
  return { counts: { good, look, open, out }, jobs: shown.filter((job) => kept.has(job)) };
}

const inUse = ({ label, keep }: Filter) =>
  keep === "ask" || keep === "show" ? [] : [{ label, keep }];

/** What the search holds besides its jobs that only this run of the app knows. */
export interface LookNow extends Pick<PhoneLook, "agent"> {
  /** Its first page opens now, to be looked at again. */
  readonly opening: boolean;
  /** Why the last Look again of a phone read nothing. */
  readonly refused: string | undefined;
}

/** The search as a phone draws it. */
export function phoneLook(look: Stored, { opening, refused, agent }: LookNow): PhoneLook {
  const { id, name, pageUrl, pages, problem, searched, stage } = look;
  const { read, remaining, whole } = roundOf(look);
  const isAgain = lookedAgain(look);
  // One that nobody could read yet waits whatever the last look again came to.
  const waits = pages.filter(
    (page) => waitsIn(page) && (!isAgain || page.inLook || page.readAt === null),
  );
  return {
    id: String(id),
    name,
    now: nowOf(look),
    site: pageUrl === null ? null : hostOf(pageUrl),
    lookedAt: searched ? look.searchedAt : look.lookedAt,
    ...(opening ? { opening } : {}),
    ...(searched ? { searched } : {}),
    endedAt: look.endedAt,
    at: look.againAt,
    of: look.againOf,
    found: look.found,
    // The yes to a provider is the computer's to ask, which `now` says.
    problem: problem === ASKS ? null : problem,
    resetsAt: look.resetsAt,
    ...(refused === undefined ? {} : { refused }),
    goesOn: stage === "done" && !searched ? look.goesOn : null,
    ...(isAgain ? { round: { read, remaining, whole } } : {}),
    again: pages.some(({ readAt }) => readAt !== null),
    missed: waits.map((page) => ({
      id: String(page.id),
      title: page.title,
      site: opensAt(page).site,
      why: page.signIn || page.trouble === null ? "signIn" : page.trouble,
    })),
    filters: [
      ...look.wishes.flatMap(({ text, on }) => (on ? [{ wish: text }] : [])),
      ...look.filters.flatMap(inUse),
    ],
    ...sorted(look),
    agent,
  };
}
