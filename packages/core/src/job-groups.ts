// How the jobs read from a page fall into groups (ARCHITECTURE §6.6). It works on saved facts
// alone, so a filter the person changes sorts the list again without the AI.
import { Schema } from "effect";

/** The most jobs read from one page, as the owner chose on 2026-12-27. */
export const JOBS_MAX = 40;

/** The most wishes of one list, taken off or not. The reading turn answers each for every job. */
export const WISHES_MAX = 12;

/** What a posting says of a wish: that it has it, that it does not, or nothing. */
export const Holds = Schema.Literals(["yes", "no", "unknown"]);

/** Whether a posting demands a thing, welcomes it, or is described by it, as an agency's is. */
export const FactKind = Schema.Literals(["must", "plus", "is"]);

export const Fact = Schema.Struct({
  label: Schema.String,
  kind: FactKind,
  /** The posting's own words for it. */
  quote: Schema.String,
});

/** What the judging turn made of a job. */
export const Verdict = Schema.Literals(["good", "look", "out"]);

/** One thing the person looks for, in their words. */
export const Wish = Schema.Struct({ text: Schema.String, on: Schema.Boolean });
export type Wish = typeof Wish.Type;

/** What a list is for: the wishes that are on, in one text whose order says nothing. */
export const soughtIn = (wishes: readonly Wish[]): string =>
  JSON.stringify(
    wishes
      .filter(({ on }) => on)
      .map(({ text }) => text)
      .toSorted(),
  );

/**
 * What the person said about jobs with a fact: leave them `out`, leave out only those that demand
 * it (`plus`), show `only` them, or `show` them all. `ask` is a question still open.
 */
export const Keep = Schema.Literals(["ask", "out", "plus", "only", "show"]);
export type Keep = typeof Keep.Type;
export const Filter = Schema.Struct({ label: Schema.String, keep: Keep });
export type Filter = typeof Filter.Type;

export interface SortedJob {
  readonly wishes: Readonly<Record<string, typeof Holds.Type>>;
  readonly facts: readonly (typeof Fact.Type)[];
  /** Null until the judging turn came to it. */
  readonly verdict: typeof Verdict.Type | null;
  /** Whether the person said no to it. */
  readonly no: boolean;
}

type Because = { readonly wish: string } | Filter | "judged" | "saidNo";
export type Grouped =
  | { readonly group: "good" }
  | { readonly group: "look"; readonly missing: readonly string[] }
  | { readonly group: "out"; readonly because: Because };

function leavesOut({ label, keep }: Filter, { facts }: SortedJob): boolean {
  const own = facts.filter((fact) => fact.label === label);
  if (keep === "out") return own.length > 0;
  if (keep === "plus") return own.some(({ kind }) => kind === "must");
  return keep === "only" && own.length === 0;
}

/** The group of `job`, with why it is left out, or the wishes its posting says nothing about. */
export function groupOf(
  job: SortedJob,
  wishes: readonly Wish[],
  filters: readonly Filter[],
): Grouped {
  if (job.no) return { group: "out", because: "saidNo" };
  const sought = wishes.filter(({ on }) => on).map(({ text }) => text);
  const against = sought.find((text) => job.wishes[text] === "no");
  if (against !== undefined) return { group: "out", because: { wish: against } };
  const filter = filters.find((each) => leavesOut(each, job));
  if (filter !== undefined) return { group: "out", because: filter };
  if (job.verdict === "out") return { group: "out", because: "judged" };
  // One the person added after the page was read has no answer here. The verdict weighs it.
  const missing = sought.filter((text) => job.wishes[text] === "unknown");
  return job.verdict === "good" && missing.length === 0
    ? { group: "good" }
    : { group: "look", missing };
}

/** Why a job is left out: its own row `requires` a thing, only `mentions` it, or is `silent`. */
export interface Why {
  readonly kind: "saidNo" | "unfit" | "against" | "requires" | "mentions" | "silent";
  /** The wish or the thing, in the words of the list, and empty where it is about the whole job. */
  readonly what: string;
}

/** `because` of a job with those `facts`, as a row says it. */
export function whyLeftOut({ facts }: Pick<SortedJob, "facts">, because: Because): Why {
  if (because === "saidNo") return { kind: "saidNo", what: "" };
  if (because === "judged") return { kind: "unfit", what: "" };
  if ("wish" in because) return { kind: "against", what: because.wish };
  const { label, keep } = because;
  if (keep === "only") return { kind: "silent", what: label };
  const demands = facts.some((fact) => fact.label === label && fact.kind === "must");
  return { kind: demands ? "requires" : "mentions", what: label };
}

/** Whether one of `wishes` names a pay, which is the one wish with a number that long. */
export const namesPay = (wishes: readonly string[]): boolean =>
  wishes.some((wish) =>
    /\p{N}{3}/u.test(wish.replaceAll(/(?<=\p{N})[.,'’٬ \u00a0](?=\p{N})/gu, "")),
  );

export interface CountedFact {
  readonly label: string;
  readonly count: number;
  readonly must: number;
  readonly plus: number;
}

/** Every fact of `jobs` with how many have it, the most common first. */
export function factsOf(jobs: readonly SortedJob[]): readonly CountedFact[] {
  const labels = new Set(jobs.flatMap(({ facts }) => facts.map(({ label }) => label)));
  const having = (label: string, kind?: typeof FactKind.Type) =>
    jobs.filter(({ facts }) =>
      facts.some((fact) => fact.label === label && (kind === undefined || fact.kind === kind)),
    ).length;
  return [...labels]
    .map((label) => ({
      label,
      count: having(label),
      must: having(label, "must"),
      plus: having(label, "plus"),
    }))
    .toSorted((a, b) => b.count - a.count);
}

/** The one question to ask now: the first open one that some jobs of the list have and some lack. */
export function questionOf(
  jobs: readonly SortedJob[],
  wishes: readonly Wish[],
  filters: readonly Filter[],
): CountedFact | undefined {
  const listed = jobs.filter((job) => groupOf(job, wishes, filters).group !== "out");
  const facts = factsOf(listed);
  return filters
    .filter(({ keep }) => keep === "ask")
    .map(({ label }) => facts.find((fact) => fact.label === label))
    .find((fact) => fact !== undefined && fact.count < listed.length);
}
