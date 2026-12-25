// When a job link's turn waits for the person's Hand back, for the main process and the page alike.
// Two rules of their own let a message start a turn on a tab the page called the person's (#407).
import type { RunEvent } from "./run-events.ts";

/** What a later turn keeps once it got past a sign-in, or ended with a note that says what to do. */
const WENT_ON: readonly RunEvent["kind"][] = ["site", "noCv", "provider", "ended"];

type Seen = {
  readonly kind: RunEvent["kind"];
  readonly reason?: string | undefined;
  readonly portal?: true | undefined;
  readonly confirmed?: boolean | undefined;
};

/** Whether the person said, after the handoff in `events`, that they fill a portal by hand. */
function byHand(events: readonly Seen[]): boolean {
  const card = events.findLastIndex(({ kind }) => kind === "site");
  const after = events.slice(card);
  return card !== -1 && events[card]?.portal === true && after.some((e) => e.confirmed === false);
}

/**
 * Whether the tab is still the person's after `runs`, the first first, as at a sign-in, until a
 * later turn goes on. One that read nothing after a Hand back leaves Hand back to press once more,
 * and so does a turn that stopped or failed after it asked. A form ready to submit waits for none,
 * and neither does a portal the person then said they fill by hand (portal.ts).
 */
export function pageWaitsAfter(runs: readonly { readonly events: readonly Seen[] }[]): boolean {
  const asked = runs.findLastIndex((run) => run.events.some(({ kind }) => kind === "handoff"));
  const handoff = runs[asked]?.events.findLast(({ kind }) => kind === "handoff");
  if (handoff === undefined || handoff.reason === "ready_to_submit") return false;
  if (byHand(runs[asked]?.events ?? [])) return false;
  const later = runs.slice(asked + 1).flatMap((run) => run.events);
  return !later.some(({ kind }) => WENT_ON.includes(kind));
}

/** A run's events this build can show, and how many it holds that it can't, where it holds any. */
export interface ShownRun {
  readonly events: readonly RunEvent[];
  readonly hidden?: number;
}

// A ready form with questions outstanding still needs the answers typed into it (Question 15). An
// event this build can't show may be a handoff, so a run holding one needs Hand back (Next 339).
export const needsHandBack = (run: ShownRun | undefined) =>
  run?.hidden !== undefined ||
  (run?.events ?? []).some(
    (event) =>
      ((event.kind === "question" || event.kind === "site") && event.needsHandBack) ||
      (event.kind === "handoff" && event.reason !== "ready_to_submit") ||
      (event.kind === "ended" && (event.reason === "tookControl" || event.reason === "byPerson")),
  );

/**
 * Whether the last handoff of `runs`, the first first, stands as a form ready to submit. An answer
 * or a card a later turn asked leaves more to fill. So does a yes to a frame's card, before the
 * handoff too, as only the turn after the one that asked fills the frame.
 */
export function readyStands(runs: readonly ShownRun[]): boolean {
  let ready = false;
  for (const { events } of runs) {
    let framed = false;
    let allowed = false;
    for (const event of events) {
      if (event.kind === "site") framed = event.framed === true;
      if (event.kind === "siteAnswer" && framed && event.confirmed) allowed = true;
      if (event.kind === "handoff") ready = event.reason === "ready_to_submit";
      if (event.kind === "answer" || (event.kind === "site" && framed) || allowed) ready = false;
    }
  }
  return ready;
}

/** Whether a question of `runs` still waits on the person's answer. */
export function questionWaits(runs: readonly ShownRun[]): boolean {
  const events = runs.flatMap((run) => run.events);
  const answered = new Set(events.map((event) => (event.kind === "answer" ? event.number : 0)));
  return events.some((event) => event.kind === "question" && !answered.has(event.number));
}

/** The requests of `run` that wait on the person's yes or no, the first first (approvals.ts). */
export function waitingApprovals(run: ShownRun | undefined): readonly number[] {
  const events = run?.events ?? [];
  const over = new Set(events.map((event) => (event.kind === "approvalAnswer" ? event.number : 0)));
  return events.flatMap((event) =>
    event.kind === "approval" && !over.has(event.number) ? [event.number] : [],
  );
}

/** Whether a run at work waits on the person's yes or no. One that ended has no agent to hear it. */
export const approvalWaits = (runs: readonly (ShownRun & { readonly state: string })[]) =>
  runs.some((run) => run.state === "working" && waitingApprovals(run).length > 0);
