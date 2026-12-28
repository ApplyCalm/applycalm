// The jobs of a search the person ticked, and which of the ticks stand once the list is another one.
import type { PhoneFound } from "@applycalm/core/phone-link/find-jobs";

/** The most jobs one yes starts (the desktop's shared/find-jobs.ts). */
export const CHOSEN_MAX = 10;

/** A tick of the person's, and whether its job stood in Left out as they ticked it. */
export interface Ticked {
  readonly id: string;
  readonly leftOut: boolean;
}

type Job = Pick<PhoneFound, "id" | "group" | "application" | "no">;

/** Whether the job can be ticked: it has no application, and the person said no no to it. */
export const isFree = ({ application, no }: Job): boolean => application === null && !no;

/** The ticks once the person pressed the tick of `job`. One over the most changes nothing. */
export function ticked(ticks: readonly Ticked[], job: Job): readonly Ticked[] {
  if (ticks.some(({ id }) => id === job.id)) return ticks.filter(({ id }) => id !== job.id);
  if (!isFree(job) || ticks.length >= CHOSEN_MAX) return ticks;
  return [...ticks, { id: job.id, leftOut: job.group === "out" }];
}

/**
 * The ticks that stand in `jobs`, and how many went as their job was left out. One whose job has an
 * application by now, or a no, goes without a word, as the row says it.
 */
export function stillTicked(ticks: readonly Ticked[], jobs: readonly Job[]) {
  const byId = new Map(jobs.map((job) => [job.id, job]));
  const free = ticks.filter(({ id }) => {
    const job = byId.get(id);
    return job !== undefined && isFree(job);
  });
  const stand = free.filter(({ id, leftOut }) => leftOut || byId.get(id)?.group !== "out");
  return { ticks: stand, leftOut: free.length - stand.length };
}
