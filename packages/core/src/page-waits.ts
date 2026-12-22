// When a job link's turn waits for the person's Hand back, for the main process and the page alike.
// Two rules of their own let a message start a turn on a tab the page called the person's (#407).
import type { RunEvent } from "./run-events.ts";

/** What a later turn keeps once it got past a sign-in, or ended with a note that says what to do. */
const WENT_ON: readonly RunEvent["kind"][] = ["site", "noCv", "provider", "ended"];

type Seen = { readonly kind: RunEvent["kind"]; readonly reason?: string | undefined };

/**
 * Whether the tab is still the person's after `runs`, the first first, as at a sign-in, until a
 * later turn goes on. One that read nothing after a Hand back leaves Hand back to press once more,
 * and so does a turn that stopped or failed after it asked. A form ready to submit waits for none.
 */
export function pageWaitsAfter(runs: readonly { readonly events: readonly Seen[] }[]): boolean {
  const asked = runs.findLastIndex((run) => run.events.some(({ kind }) => kind === "handoff"));
  const handoff = runs[asked]?.events.findLast(({ kind }) => kind === "handoff");
  if (handoff === undefined || handoff.reason === "ready_to_submit") return false;
  const later = runs.slice(asked + 1).flatMap((run) => run.events);
  return !later.some(({ kind }) => WENT_ON.includes(kind));
}
