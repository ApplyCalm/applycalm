// Places each entry the files give under its job, beside the jobs My profile holds. The review and
// the save both use it, so the save writes nothing the review did not show (ARCHITECTURE §7, step 1).
import type { StoredEntry } from "@applycalm/core/profile";
import type { ProposedEntry } from "@applycalm/harness-bridge/tools/import";
import { endsEarly } from "@applycalm/core/import-review";

/** Two names that differ only in case or spacing are one name. */
export const same = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

type Dated = Pick<StoredEntry, "startDate" | "endDate">;

// A month as YYYY-MM, which sorts as text: a year alone starts in January and ends in December,
// and no end date is now.
const startOf = (month: string) => (month.length === 4 ? `${month}-01` : month);
const endOf = (month: string | null) => {
  if (month === null) return "9999-12";
  return month.length === 4 ? `${month}-12` : month;
};

// An entry with one date keeps it as its end (ARCHITECTURE §6.2), so it starts there too.
const firstOf = (dates: Dated) => dates.startDate ?? dates.endDate;

// An end before the start is none: the review asks the person for it.
const hasNoEnd = ({ startDate, endDate }: Dated) =>
  endDate === null || endsEarly({ from: startDate }, endDate);

function overlap(held: Dated, found: Dated): boolean {
  const [heldFrom, foundFrom] = [firstOf(held), firstOf(found)];
  if (heldFrom === null || foundFrom === null) return true;
  // Where the file's end is before the start, all it says for certain is when the entry began.
  const foundEnd = found.endDate !== null && hasNoEnd(found) ? found.startDate : found.endDate;
  return startOf(heldFrom) <= endOf(foundEnd) && startOf(foundFrom) <= endOf(held.endDate);
}

/**
 * The entry of My profile `found` is: one type, organisation and title, at dates that overlap. Of
 * several, the one with the same dates, whatever order My profile lists them in.
 */
export function heldAs(
  found: ProposedEntry,
  stored: readonly StoredEntry[],
): StoredEntry | undefined {
  const alike = stored.filter(
    (entry) =>
      entry.type === found.type &&
      same(entry.org) === same(found.org) &&
      same(entry.title) === same(found.title) &&
      overlap(entry, found),
  );
  const own = alike.find(
    (entry) => entry.startDate === found.startDate && entry.endDate === found.endDate,
  );
  return own ?? alike[0];
}

/** One job of the import, or an organisation's entries that sit under no job. */
export interface ImportJob {
  readonly org: string;
  /** The job as the files give it, when they do. */
  readonly role: ProposedEntry | undefined;
  /** The job of My profile it is, or the one the files' entries join, when there is one. */
  readonly held: StoredEntry | undefined;
  /** The new entries under the job, or under no job when it has neither role nor held. */
  readonly entries: readonly ProposedEntry[];
}

interface Placing {
  readonly role: ProposedEntry | undefined;
  readonly held: StoredEntry | undefined;
  readonly dates: Dated;
  readonly entries: ProposedEntry[];
}

// Only these sit under a job in My profile; education and certificates sit under none.
const UNDER_A_JOB: ReadonlySet<string> = new Set(["project", "achievement"]);

// A job holds an entry when it ran in the entry's first month, or in any month of its first year.
function holds(job: Dated, entry: Dated): boolean {
  const [jobFrom, entryFrom] = [firstOf(job), firstOf(entry)];
  if (jobFrom === null || entryFrom === null) return false;
  return (
    startOf(jobFrom) <= endOf(entryFrom) &&
    startOf(entryFrom) <= endOf(hasNoEnd(job) ? null : job.endDate)
  );
}

// The job that started last. A job with one date starts at it, and a job with no date comes last.
const startKey = (job: Placing) => {
  const from = firstOf(job.dates);
  return from === null ? "" : startOf(from);
};
const latest = (jobs: readonly Placing[]) =>
  jobs.toSorted((a, b) => startKey(b).localeCompare(startKey(a)))[0];

// Of the jobs that hold an entry, one whose end the review still asks for may have ended before it.
const holding = (jobs: readonly Placing[], entry: Dated) => {
  const all = jobs.filter(({ dates }) => holds(dates, entry));
  const sure = all.filter(({ dates }) => dates.endDate === null || !hasNoEnd(dates));
  return latest(sure) ?? latest(all) ?? latest(jobs);
};

/** The job of My profile an entry goes under, by the entry's id, where that is known. */
export type Under = Readonly<Record<string, number>>;

function jobsAt(
  org: string,
  here: readonly ProposedEntry[],
  { stored, under }: { readonly stored: readonly StoredEntry[]; readonly under: Under },
) {
  const heldRoles = stored.filter(
    (entry) => entry.type === "role" && same(entry.org) === same(org),
  );
  const given = here.filter((found) => found.type === "role");
  // A job My profile holds with a start keeps its dates, as the review shows them and the save
  // files under it; with no start, the files' dates say more.
  const proposed = given.map((role): Placing => {
    const held = heldAs(role, heldRoles);
    const dates = held !== undefined && held.startDate !== null ? held : role;
    return { role, held, dates, entries: [] };
  });
  const taken = new Set(proposed.map((job) => job.held));
  const others = heldRoles
    .filter((held) => !taken.has(held))
    .map((held): Placing => ({ role: undefined, held, dates: held, entries: [] }));
  const jobs = [...proposed, ...others];
  const loose: ProposedEntry[] = [];
  for (const found of here) {
    const own = jobs.find(({ held }) => held !== undefined && held.id === under[found.id]);
    if (own !== undefined) {
      own.entries.push(found);
      continue;
    }
    if (found.type === "role" || heldAs(found, stored) !== undefined) continue;
    const job = UNDER_A_JOB.has(found.type) ? holding(jobs, found) : undefined;
    (job?.entries ?? loose).push(found);
  }
  const placed = jobs
    .filter((job) => job.role !== undefined || job.entries.length > 0)
    .map(({ role, held, entries }): ImportJob => ({ org, role, held, entries }));
  if (loose.length === 0) return placed;
  return [...placed, { org, role: undefined, held: undefined, entries: loose }];
}

/** The import's jobs, organisation by organisation in the order the files first name them. */
export function jobsOf(
  entries: readonly ProposedEntry[],
  stored: readonly StoredEntry[],
  under: Under = {},
): ImportJob[] {
  // Each organisation keeps the spelling the files first give it.
  const orgs = new Map<string, string>();
  for (const found of entries) if (!orgs.has(same(found.org))) orgs.set(same(found.org), found.org);
  return [...orgs].flatMap(([key, name]) =>
    jobsAt(
      name.trim(),
      entries.filter((found) => same(found.org) === key),
      { stored, under },
    ),
  );
}
