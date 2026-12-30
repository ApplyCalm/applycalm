// When a job link's turn waits for the person's Hand back, for the main process and the page alike.
// Two rules of their own let a message start a turn on a tab the page called the person's (#407).
import type { RunEvent } from "./run-events.ts";

/** What a later turn keeps once it got past a sign-in, or ended with a note that says what to do. */
const WENT_ON: readonly RunEvent["kind"][] = ["site", "noCv", "provider", "ended"];

type Seen = {
  readonly kind: RunEvent["kind"];
  readonly reason?: string | undefined;
  readonly board?: true | undefined;
  readonly portal?: true | undefined;
  readonly framed?: true | undefined;
  readonly confirmed?: boolean | undefined;
};
type SeenRuns = readonly { readonly events: readonly Seen[] }[];

/**
 * Whether they said by hand to the last site card of `events` but a frame's, a portal's or the one
 * a job board got once they said that it is no portal.
 */
function leftToPerson(events: readonly Seen[]): boolean {
  const at = events.findLastIndex(({ kind, framed }) => kind === "site" && framed !== true);
  const answer = events.slice(at).find(({ kind }) => kind === "siteAnswer");
  const portals = events[at]?.portal || (events[at]?.board && events.some(({ portal }) => portal));
  return portals === true && answer?.confirmed === false;
}

/**
 * Whether the person fills the government portal of `runs` by hand, by their last word on it
 * (portal.ts). What a fill left for them, as a question or a sign-in, then waits on nobody.
 */
export const byHand = (runs: SeenRuns): boolean => leftToPerson(runs.flatMap((run) => run.events));

/** Whether the person said by hand of a portal at any time in `events`, whatever they said later. */
export const saidByHand = (events: readonly Seen[]): boolean =>
  // Only an answer changes it, and a run may hold thousands of other events.
  events.some(
    ({ kind }, index) => kind === "siteAnswer" && leftToPerson(events.slice(0, index + 1)),
  );

/**
 * Whether the tab is still the person's after `runs`, the first first, as at a sign-in, until a
 * later turn goes on. One that read nothing after a Hand back leaves Hand back to press once more,
 * and so does a turn that stopped or failed after it asked. A form ready to submit waits for none,
 * and neither does a portal the person since said they fill by hand, whatever they said after that.
 */
export function pageWaitsAfter(runs: SeenRuns): boolean {
  const asked = runs.findLastIndex((run) => run.events.some(({ kind }) => kind === "handoff"));
  const handoff = runs[asked]?.events.findLast(({ kind }) => kind === "handoff");
  if (handoff === undefined || handoff.reason === "ready_to_submit") return false;
  const later = runs.slice(asked + 1).flatMap((run) => run.events);
  const since = [...(runs[asked]?.events ?? []), ...later];
  if (saidByHand(since.slice(since.indexOf(handoff)))) return false;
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
 * handoff too, as only the turn after the one that asked fills the frame. So does any word on a
 * portal since, as the form is not looked after while the person fills it by hand, a no to the
 * form's own site, and the note that its page is gone.
 */
export function readyStands(runs: SeenRuns): boolean {
  let ready = false;
  for (const { events } of runs) {
    let framed = false;
    let allowed = false;
    for (const event of events) {
      if (event.kind === "site") framed = event.framed === true;
      if (event.kind === "siteAnswer" && framed && event.confirmed === true) allowed = true;
      if (event.kind === "handoff") ready = event.reason === "ready_to_submit";
      const asked = event.kind === "site" && (framed || event.portal === true);
      const refused = event.kind === "siteAnswer" && !framed && event.confirmed === false;
      if (event.kind === "answer" || event.kind === "formGone") ready = false;
      if (asked || allowed || refused) ready = false;
    }
  }
  return ready;
}

/**
 * What the form of `runs` waits as while it stands as ready to submit: ready, or on the person once
 * its page closed with the app, as they have it filled or opened again first.
 */
export function readyAs(runs: SeenRuns): "ready" | "needs_you" | undefined {
  if (!readyStands(runs)) return undefined;
  const events = runs.flatMap((run) => run.events);
  const at = events.findLastIndex(({ kind }) => kind === "handoff");
  return events.slice(at).some(({ kind }) => kind === "pageClosed") ? "needs_you" : "ready";
}

/**
 * Whether what was filled in is over for good by what came `since`: its page was noted as gone, or
 * the person said that its site is not the one.
 */
export function formOver(since: readonly Seen[]): boolean {
  let framed = false;
  return since.some((event) => {
    if (event.kind === "site") framed = event.framed === true;
    const refused = event.kind === "siteAnswer" && !framed && event.confirmed === false;
    return refused || event.kind === "formGone";
  });
}

/**
 * The part of `events` about the form that stands now: what came after its page was last gone, as
 * noted once it was to be filled again, or as the app closed on a turn.
 */
export function onThisForm<E extends { readonly kind: string }>(
  events: readonly E[],
): readonly E[] {
  const gone = events.findLastIndex(
    (event) => event.kind === "formGone" || (event.kind === "ended" && "cutOff" in event),
  );
  return events.slice(gone + 1);
}

interface SeenForm {
  readonly kind: RunEvent["kind"];
  readonly form?: string | undefined;
  readonly sent?: boolean | undefined;
  readonly noAnswer?: true | undefined;
  readonly notApplication?: true | undefined;
  readonly notArrived?: true | undefined;
}

/**
 * Whether a form of the application was sent in `events`, or may have been. One that Send it let go
 * counts until its end says that it never went, unless it was known to be no application. One the
 * person said did not arrive counts no more.
 */
export function maybeSentIn(events: readonly SeenForm[]): boolean {
  return events.some((event) => {
    if (event.kind === "applied") return true;
    if (event.kind === "maybeSent") return event.notArrived !== true;
    if (event.kind !== "heldLetGo" || event.notApplication === true) return false;
    const end = events.find(({ kind, form }) => kind === "heldEnded" && form === event.form);
    return end === undefined || end.sent === true || end.noAnswer === true;
  });
}

/** Whether a question of `runs` still waits on the person's answer. By hand, none does. */
export function questionWaits(runs: readonly ShownRun[]): boolean {
  if (byHand(runs)) return false;
  const events = runs.flatMap((run) => run.events);
  const answered = new Set(events.map((event) => (event.kind === "answer" ? event.number : 0)));
  return events.some((event) => event.kind === "question" && !answered.has(event.number));
}

// What an agent does on its way. A turn with nothing else left the person nothing to answer.
const ON_THE_WAY: readonly RunEvent["kind"][] = [
  "agentUsed",
  "ownSetup",
  "missingFiles",
  "step",
  "agent",
  "call",
  "lookedAt",
  "toolProblem",
  "followUpPlan",
  "followTip",
  "filled",
  "attached",
  "download",
  "approval",
  "approvalAnswer",
];

/** The last of `events` that says how a run stands. A file its page gave can come after its end. */
export const lastWord = <E extends { readonly kind: string }>(events: readonly E[]) =>
  events.findLast(({ kind }) => kind !== "download");

/**
 * Whether the last turn of `runs` ended by itself with nothing for the person to answer. One that
 * ended early or left a card has its own words, and a page still with the person has Hand back.
 */
export function askedNothing(runs: readonly (ShownRun & { readonly state: string })[]): boolean {
  const last = runs.at(-1);
  if (last?.state !== "ended" || last.hidden !== undefined || pageWaitsAfter(runs)) return false;
  return last.events.every(({ kind }) => ON_THE_WAY.includes(kind));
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

/**
 * The runs that still count for what comes next. One whose turn only answered comments on a CV the
 * person gave up since (bring-back.ts) is as good as never run.
 */
export const countedRuns = <R extends ShownRun>(runs: readonly R[]): readonly R[] =>
  runs.filter((run) => !run.events.some((event) => event.kind === "cvGivenUp"));

const ON_CARD: readonly RunEvent["kind"][] = ["fit", "cvChoice", "skip"];

/** The events of `runs` since the last word on the CV card, that word first, or all with no card. */
export function sinceCard(runs: readonly ShownRun[]): readonly RunEvent[] {
  const events = runs.flatMap((run) => run.events);
  return events.slice(
    Math.max(
      0,
      events.findLastIndex(({ kind }) => ON_CARD.includes(kind)),
    ),
  );
}

/** Where the CV stands: not proposed, to choose, to tailor, its changes to read, or approved. */
export type CvStep = "unproposed" | "choice" | "tailoring" | "changes" | "approved";

const STEP_OF = {
  tailor: "changes",
  tailorAsked: "tailoring",
  tailorApproved: "approved",
} as const;

export function cvStep(runs: readonly ShownRun[]): CvStep {
  const events = sinceCard(runs);
  const [card] = events;
  if (card === undefined || !ON_CARD.includes(card.kind)) return "unproposed";
  if (card.kind !== "cvChoice") return "choice";
  const steps = events.flatMap(({ kind }) =>
    kind === "tailor" || kind === "tailorAsked" || kind === "tailorApproved" ? [STEP_OF[kind]] : [],
  );
  return steps.at(-1) ?? "tailoring";
}

interface LastOnCv {
  readonly kind: string;
  readonly dropped?: readonly number[];
  readonly offNow?: readonly number[];
  readonly brought?: { readonly off?: readonly number[] };
}

/**
 * The changes the app keeps as off, by their place, where `last` came last of the changes, the
 * comments on them and their approval. Undefined where it keeps none, so each one counts as on.
 */
export const keptOff = (last: LastOnCv | undefined): readonly number[] | undefined =>
  last?.kind === "tailorAsked" ? (last.offNow ?? last.dropped) : last?.brought?.off;

/** Whether the card of the CV waits on the person. */
export const cvCardWaits = (runs: readonly ShownRun[]): boolean =>
  ["choice", "changes"].includes(cvStep(runs));
