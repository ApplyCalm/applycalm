// The job an agent outside ApplyCalm suggests, which waits for the person on every page
// (ARCHITECTURE §3.7).
import { useEffect, useState } from "react";
import type { AnswerOutside, OutsideAnswered, OutsideJob } from "../../shared/outside-agents.ts";
import { latestReads } from "../latest.ts";

/** The job that waits, and how the person answers it. A preview page draws one and answers none. */
export interface OutsideWaiting {
  readonly job: OutsideJob | undefined;
  readonly answer: ((given: AnswerOutside) => Promise<OutsideAnswered>) | undefined;
}

/** Read again each time the app tells of a card that came or went. It never takes the focus. */
export function useOutsideJob(): OutsideWaiting {
  const [job, setJob] = useState<OutsideJob | null>(null);
  useEffect(() => {
    const reads = latestReads(setJob);
    const reload = () => void reads.read(() => window.applycalm.getOutsideJob());
    reload();
    const stop = window.applycalm.onOutsideJobChanged(reload);
    return () => {
      reads.stop();
      stop();
    };
  }, []);
  // The person pressed its notification, so the page with its card comes on show.
  useEffect(
    () =>
      window.applycalm.onOpenOutsideJob(() => {
        location.hash = "#workspace/new";
      }),
    [],
  );
  return { job: job ?? undefined, answer: window.applycalm.answerOutsideJob };
}
