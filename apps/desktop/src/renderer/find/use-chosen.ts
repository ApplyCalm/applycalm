// The jobs of a list the person ticked, and what their last yes made of them.
import { useEffect, useState } from "react";
import type { Look } from "../../shared/find-jobs.ts";
import { type FoundList, ticked, type Ticks, ticksIn } from "./found-list.ts";

// Kept by search, so the ticks are there still when the person comes back from adding a CV.
const keptTicks = new Map<string, Ticks>();
const NONE: Ticks = { ticks: [], gone: 0 };

/** The jobs the person ticked, and how many applications their last yes made. */
export function useChosen(look: Look, list: FoundList) {
  const [last, setTicks] = useState(keptTicks.get(look.id) ?? NONE);
  const now = ticksIn(last, list);
  if (now !== last) setTicks(now);
  useEffect(() => {
    keptTicks.set(look.id, last);
  }, [look.id, last]);
  const [made, setMade] = useState<number>();
  const { ticks: kept, gone } = now;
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
    gone,
    tick: (job: string) => {
      setMade(undefined);
      const ticks = ticked(chosen, job, look.jobs).map((id) => ({ id, leftOut: leftOut(id) }));
      setTicks({ ticks, gone: 0 });
    },
    made,
    setMade,
    began: (applications: number) => {
      setTicks(NONE);
      setMade(applications);
    },
  };
}
