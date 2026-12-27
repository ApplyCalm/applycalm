// What the page of found jobs draws from a look (ARCHITECTURE §6.6): the three groups, the filters
// in use and on offer, and the one question. It all comes from saved facts.
import {
  type CountedFact,
  factsOf,
  type Filter,
  type Grouped,
  groupOf,
  questionOf,
} from "@applycalm/core/job-groups";
import { CHOSEN_MAX, type FoundJob, type Look, type SetFilter } from "../../shared/find-jobs.ts";

type LeftOut = Extract<Grouped, { group: "out" }>["because"];

export interface ListRow {
  readonly job: FoundJob;
  /** The wishes its posting says nothing about. */
  readonly missing: readonly string[];
  readonly because?: LeftOut;
}

type Keep = SetFilter["keep"];
export type Chip = { readonly wish: string } | Filter;
export type Offer =
  | { readonly wish: string }
  | { readonly label: string; readonly keep: Keep; readonly count: number };

export interface FoundList {
  readonly good: readonly ListRow[];
  readonly look: readonly ListRow[];
  readonly out: readonly ListRow[];
  readonly chips: readonly Chip[];
  readonly offers: readonly Offer[];
  readonly question: CountedFact | undefined;
  /** How many jobs nobody compared with the profile yet. */
  readonly unjudged: number;
}

const inUse = ({ keep }: Filter) => keep !== "ask" && keep !== "show";

function offersOf({ label, count, must, plus }: CountedFact): readonly Offer[] {
  return [
    { label, keep: "out", count },
    ...(must > 0 && plus > 0 ? [{ label, keep: "plus" as const, count: must }] : []),
    { label, keep: "only", count },
  ];
}

export function foundList({ jobs, wishes, filters, stage }: Look): FoundList {
  const rows = jobs.map((job) => ({ job, at: groupOf(job, wishes, filters) }));
  const used = filters.filter(inUse);
  const free = factsOf(jobs).filter(({ label }) => !used.some((filter) => filter.label === label));
  return {
    good: rows.flatMap(({ job, at }) => (at.group === "good" ? [{ job, missing: [] }] : [])),
    look: rows.flatMap(({ job, at }) =>
      at.group === "look" ? [{ job, missing: at.missing }] : [],
    ),
    out: rows.flatMap(({ job, at }) =>
      at.group === "out" ? [{ job, missing: [], because: at.because }] : [],
    ),
    chips: [...wishes.filter(({ on }) => on).map(({ text }) => ({ wish: text })), ...used],
    offers: [
      ...wishes.filter(({ on }) => !on).map(({ text }) => ({ wish: text })),
      ...free.flatMap(offersOf),
    ],
    question: stage === "reading" ? undefined : questionOf(jobs, wishes, filters),
    unjudged: jobs.filter(({ verdict }) => verdict === null).length,
  };
}

/** A tick of the person's, and whether its job stood in Left out as they ticked it. */
export interface Ticked {
  readonly id: string;
  readonly leftOut: boolean;
}

/** The ticks that stand. An answer or a filter that leaves a job out takes its tick off. */
export function stillTicked(ticks: readonly Ticked[], { out }: FoundList): readonly Ticked[] {
  const gone = new Set(out.map(({ job }) => job.id));
  return ticks.filter(({ id, leftOut }) => leftOut || !gone.has(id));
}

/** The ids chosen once the person pressed the tick of `id`. */
export function ticked(
  chosen: readonly string[],
  id: string,
  jobs: readonly FoundJob[],
): readonly string[] {
  const free = new Set(jobs.filter((job) => job.application === null).map((job) => job.id));
  const kept = chosen.filter((each) => free.has(each));
  if (kept.includes(id)) return kept.filter((each) => each !== id);
  return free.has(id) && kept.length < CHOSEN_MAX ? [...kept, id] : kept;
}
