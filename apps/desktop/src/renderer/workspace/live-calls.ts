// The detailed view of a run (T3_FEATURES, tool-call display modes): beside the simple view's
// steps, each call the agent made of one of ApplyCalm's tools, with what came of it.
import type { CallDid } from "@applycalm/core/run-calls";
import type { FeedEvent } from "../../shared/job.ts";
import type { CallRow } from "./call-row.ts";
import type { RunRow, Step } from "../preview/model.ts";

type Called = Extract<FeedEvent, { kind: "call" }>;

// The step a call adds to the run itself, which then tells of the call too.
const TELLS: Partial<Record<CallDid, readonly Step[]>> = {
  openPage: ["openedJob"],
  keepJob: ["readJob"],
  findRoute: ["foundApplyPage", "foundBoardForm"],
  attach: ["attachedCv"],
};
const FILLS: readonly CallDid[] = ["type", "choose", "tick"];

/**
 * The rows with `event` on them: on the row its own step or field has already, or on a new one. A
 * step comes just before its call, so after `before`, another call, no step is this one's.
 */
function withCall(
  rows: readonly RunRow[],
  event: Called,
  before: FeedEvent | undefined,
): readonly RunRow[] {
  const { did, came } = event;
  const row: CallRow = { at: new Date(event.at), did, came };
  const last = rows.at(-1);
  // An act whose page then tried to send its form happened too, so it has a step or field.
  const went = came === "done" || came === "pageSends";
  if (!went || before?.kind === "call" || last === undefined || !("step" in last))
    return [...rows, row];
  const told = TELLS[did]?.includes(last.step) === true;
  if (told && came === "done") return rows;
  if (!told && (last.step !== "filledFields" || !FILLS.includes(did))) return [...rows, row];
  const { at, detail } = last;
  return [...rows.slice(0, -1), { ...row, at, ...(detail === undefined ? {} : { detail }) }];
}

/** What can come between a step and its call: the agent's words, and what it did beside the page. */
const BETWEEN: ReadonlySet<FeedEvent["kind"]> = new Set([
  "agent",
  "lookedAt",
  "toolProblem",
  "followUpPlan",
  "followTip",
]);

/** Every row of a run's detailed view, each field on its own, with `stepOf` for the other steps. */
export const detailedRows = (
  events: readonly FeedEvent[],
  stepOf: (event: FeedEvent) => readonly RunRow[],
): readonly RunRow[] =>
  events.reduce<readonly RunRow[]>((rows, event, index) => {
    if (event.kind === "call") {
      const before = events.slice(0, index).findLast(({ kind }) => !BETWEEN.has(kind));
      return withCall(rows, event, before);
    }
    if (event.kind !== "filled") return [...rows, ...stepOf(event)];
    const detail = event.field === "" ? {} : { detail: event.field };
    return [...rows, { at: new Date(event.at), step: "filledFields", ...detail }];
  }, []);
