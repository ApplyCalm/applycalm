// The jobs of a list the person ticked, and what their last yes made of them.
import { useState } from "react";
import type { Look } from "../../shared/find-jobs.ts";
import { type FoundList, stillTicked, type Ticked, ticked, untickedBy } from "./found-list.ts";

// Kept by search, so the ticks are there still when the person comes back from adding a CV.
const keptTicks = new Map<string, readonly Ticked[]>();

/** The jobs the person ticked, and how many applications their last yes made. */
export function useChosen(look: Look, list: FoundList) {
  const [ticks, showTicks] = useState(keptTicks.get(look.id) ?? []);
  const setTicks = (next: readonly Ticked[]) => {
    keptTicks.set(look.id, next);
    showTicks(next);
  };
  const [made, setMade] = useState<number>();
  const kept = stillTicked(ticks, list);
  // A job whose application started elsewhere meanwhile is no longer chosen.
  const jobs = look.jobs.filter(
    ({ id, application, no }) => application === null && !no && kept.some((each) => each.id === id),
  );
  const chosen = jobs.map(({ id }) => id);
  const leftOut = (id: string) =>
    kept.find((each) => each.id === id)?.leftOut ?? list.out.some(({ job }) => job.id === id);
  return {
    jobs,
    chosen,
    /** How many they ticked that were left out since, until the next tick. */
    gone: untickedBy(ticks, list),
    tick: (job: string) => {
      setMade(undefined);
      setTicks(ticked(chosen, job, look.jobs).map((id) => ({ id, leftOut: leftOut(id) })));
    },
    made,
    setMade,
    began: (applications: number) => {
      setTicks([]);
      setMade(applications);
    },
  };
}
