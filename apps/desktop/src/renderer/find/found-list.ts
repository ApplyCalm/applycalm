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
  /** Those nobody compared with the profile yet, and nothing leaves out. */
  readonly open: readonly ListRow[];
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

/**
 * How many jobs are new to the person, but for those they said no to, and whether others stand
 * beside the new ones, so a mark says it.
 */
export const newIn = ({ jobs }: Pick<Look, "jobs">) => ({
  count: jobs.filter(({ fresh, no }) => fresh && !no).length,
  marked: jobs.some(({ fresh }) => !fresh),
});

/** How many of the new jobs stand in Left out, for another reason than a no. */
export const newLeftOut = ({ out }: FoundList): number =>
  out.filter(({ job: { fresh, no } }) => fresh && !no).length;

/** The new jobs first, and each kind in the order its pages showed them. */
const newestFirst = (jobs: readonly FoundJob[]) =>
  jobs.toSorted((one, other) => Number(other.fresh) - Number(one.fresh));

export function foundList({ jobs, wishes, filters, stage }: Look): FoundList {
  const rows = newestFirst(jobs).map((job) => ({ job, at: groupOf(job, wishes, filters) }));
  const used = filters.filter(inUse);
  const free = factsOf(jobs).filter(({ label }) => !used.some((filter) => filter.label === label));
  return {
    good: rows.flatMap(({ job, at }) => (at.group === "good" ? [{ job, missing: [] }] : [])),
    look: rows.flatMap(({ job, at }) =>
      at.group === "look" && job.verdict !== null ? [{ job, missing: at.missing }] : [],
    ),
    open: rows.flatMap(({ job, at }) =>
      at.group === "look" && job.verdict === null ? [{ job, missing: at.missing }] : [],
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
    unjudged: jobs.filter(({ verdict, no }) => verdict === null && !no).length,
  };
}

/** An answer to the question about a fact, with how many jobs it leaves out. */
interface Answer {
  readonly keep: "plus" | "out" | "show";
  readonly out: number;
}

/** The answers to `asked`, the first of which keeps the jobs that only welcome it. */
export const answersTo = ({ count, must, plus }: CountedFact): readonly Answer[] => [
  ...(must > 0 && plus > 0 ? [{ keep: "plus" as const, out: must }] : []),
  { keep: "out", out: count },
  { keep: "show", out: 0 },
];

/** Why a job is left out: its own row `requires` a thing, only `mentions` it, or is `silent`. */
export interface Why {
  readonly kind: "saidNo" | "unfit" | "against" | "requires" | "mentions" | "silent";
  /** The wish or the thing, in the words of the list, and empty where it is about the whole job. */
  readonly what: string;
}

export function whyOf({ job, because }: ListRow): Why | undefined {
  if (because === undefined) return undefined;
  if (because === "saidNo") return { kind: "saidNo", what: "" };
  if (because === "judged") return { kind: "unfit", what: "" };
  if ("wish" in because) return { kind: "against", what: because.wish };
  const { label, keep } = because;
  if (keep === "only") return { kind: "silent", what: label };
  const demands = job.facts.some((fact) => fact.label === label && fact.kind === "must");
  return { kind: demands ? "requires" : "mentions", what: label };
}

/** Each reason of `rows` once, with how many it holds for, the most common first. */
export function whysOf(rows: readonly ListRow[]): readonly (Why & { readonly count: number })[] {
  const whys = rows.flatMap((row) => whyOf(row) ?? []);
  const same = (one: Why, other: Why) => one.kind === other.kind && one.what === other.what;
  return whys
    .filter((why, at) => whys.findIndex((each) => same(each, why)) === at)
    .map((why) => ({ ...why, count: whys.filter((each) => same(each, why)).length }))
    .toSorted((a, b) => b.count - a.count);
}

/** Whether one of `wishes` names a pay, which is the one wish with a number that long. */
export const namesPay = (wishes: readonly string[]): boolean =>
  wishes.some((wish) =>
    /\p{N}{3}/u.test(wish.replaceAll(/(?<=\p{N})[.,'’٬ \u00a0](?=\p{N})/gu, "")),
  );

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

/** How many ticks of the person's went as their job was left out, by a comparison or a filter. */
export const untickedBy = (ticks: readonly Ticked[], list: FoundList): number =>
  ticks.length - stillTicked(ticks, list).length;

/** The ids chosen once the person pressed the tick of `id`. */
export function ticked(
  chosen: readonly string[],
  id: string,
  jobs: readonly FoundJob[],
): readonly string[] {
  const free = new Set(
    jobs.filter((job) => job.application === null && !job.no).map((job) => job.id),
  );
  const kept = chosen.filter((each) => free.has(each));
  if (kept.includes(id)) return kept.filter((each) => each !== id);
  return free.has(id) && kept.length < CHOSEN_MAX ? [...kept, id] : kept;
}
