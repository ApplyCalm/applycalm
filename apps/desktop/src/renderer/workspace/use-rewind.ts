// "Edit from here" in an open application (docs/T3_FEATURES.md §3), and why it is off now. The main
// process refuses it on the same grounds (job-rewind.ts).
import { useMemo } from "react";
import type { JobView } from "../../shared/job.ts";
import { siteOf } from "./live-portal.ts";
import { unansweredQuestions } from "./live-questions.ts";
import type { RunActions } from "./run-actions.ts";

/**
 * A turn works or is about to, the agent waits for an answer, or a form waits for Send it.
 */
export type RewindOff = "working" | "asked" | "held";

export function rewindOffFor(view: JobView): RewindOff | undefined {
  if (view.working || view.goingOn) return "working";
  const asks = (view.approvals?.length ?? 0) > 0 || unansweredQuestions(view).size > 0;
  if (asks || siteOf(view).waiting !== undefined) return "asked";
  return view.heldOpen.length + view.heldWaiting.length > 0 ? "held" : undefined;
}

/** "Edit from here" in application `id`, once it is read and while its message box takes words. */
export function useRewind(id: string, view: JobView | undefined): RunActions["rewind"] {
  const offered = view !== undefined;
  const off = view && rewindOffFor(view);
  return useMemo(
    () =>
      offered
        ? { off, to: (of) => window.applycalm.rewindJobMessage({ application: id, ...of }) }
        : undefined,
    [id, offered, off],
  );
}
