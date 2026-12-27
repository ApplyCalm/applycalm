// Which applications wait for the person now, and with what. The sidebar's count, the Applications
// page and Your turn all ask here, so they never tell different numbers (DESIGN.md, Your turn).
import type { ThreadState } from "../../shared/threads.ts";
import type { LineEntry } from "../../shared/waiting-line.ts";
import type { Listed, Waiting } from "../preview/model.ts";

/** The places of Your turn, in the order the person goes through them. */
export const TURN_KINDS = ["addresses", "changes", "questions", "ready", "rest"] as const;
export type TurnKind = (typeof TURN_KINDS)[number];

/** An application that waits for the person, with the step it waits for. */
export interface WaitingJob extends Listed {
  readonly waiting: Waiting;
}

type Line = { readonly entries: readonly Pick<LineEntry, "application">[] } | undefined;

/**
 * Whether application `id` waits for the agent, whatever its last turn left for the person. Only a
 * helper that asks for a yes waits for the person from inside the line.
 */
export const waitsForAgent = ({ id, waiting }: Pick<Listed, "id" | "waiting">, line: Line) =>
  waiting !== "helper" && line?.entries.some(({ application }) => application === id) === true;

interface Known {
  readonly workingOn: readonly Listed[];
  readonly line?: Line;
  readonly threads?: readonly Pick<ThreadState, "applicationId" | "snoozedUntil">[] | undefined;
  readonly now: Date;
}

const since = ({ askedAt, changed }: Listed): number => (askedAt ?? changed).getTime();

/** The applications that wait for the person, the one that waited longest first. */
export function waitingNow({ workingOn, line, threads = [], now }: Known): readonly WaitingJob[] {
  const later = new Set(
    threads
      .filter(({ snoozedUntil: until }) => until !== null && Date.parse(until) > now.getTime())
      .map(({ applicationId }) => applicationId),
  );
  return workingOn
    .flatMap((one) => {
      const { waiting } = one;
      const waits = waiting !== undefined && !later.has(one.id) && !waitsForAgent(one, line);
      return waits ? [{ ...one, waiting }] : [];
    })
    .toSorted((a, b) => since(a) - since(b));
}

const PLACES: Readonly<Record<Waiting, TurnKind>> = {
  site: "addresses",
  portal: "addresses",
  frameSite: "addresses",
  cvChanges: "changes",
  question: "questions",
  ready: "ready",
  fit: "rest",
  approval: "rest",
  suggestion: "rest",
  helper: "rest",
  page: "rest",
  form: "rest",
  refill: "rest",
  goAhead: "rest",
  stopped: "rest",
  noCv: "rest",
  tryAgain: "rest",
  provider: "rest",
  savedStatus: "rest",
};

/** Where Your turn shows an application. One whose details can't be read has only its status. */
export const kindOf = ({ waiting, status }: Pick<WaitingJob, "waiting" | "status">): TurnKind =>
  waiting === "savedStatus" && status === "ready" ? "ready" : PLACES[waiting];

export interface TurnSection {
  readonly kind: TurnKind;
  readonly rows: readonly WaitingJob[];
}

/** Every place of Your turn with what waits there, also those with nothing. */
export const waitingBySection = (waiting: readonly WaitingJob[]): readonly TurnSection[] =>
  TURN_KINDS.map((kind) => ({ kind, rows: waiting.filter((one) => kindOf(one) === kind) }));
