// What only a helper's run is saved with (ARCHITECTURE §3.7). None is an event of a feed, so an
// application's own runs never hold one, and a build from before one leaves it as saved.
import { Schema } from "effect";
import type { AgentUsed, SavedEventsJson } from "./run-events.ts";

export type HelperEvents = (typeof SavedEventsJson)["Type"];

/** The first event of every helper. `by` stands on one the person asked, and on no agent's. */
const TaskGiven = Schema.Struct({
  kind: Schema.Literal("helperTask"),
  task: Schema.String,
  by: Schema.optionalKey(Schema.Literal("person")),
  at: Schema.String,
});
export const isTask = Schema.is(TaskGiven);

/**
 * Why a helper failed: it ran out of time, its AI ended without an answer or could not start, the
 * provider would have sent what it is told somewhere other than the person agreed to, or the person
 * took back the site whose details it was about to get.
 */
export const HelperFailure = Schema.Literals([
  "outOfTime",
  "noAnswer",
  "notReady",
  "providerChanged",
  "siteTakenBack",
]);
export type HelperFailure = typeof HelperFailure.Type;

/** Kept with a failed helper, as `TaskGiven` is with every one. */
const Failed = Schema.Struct({
  kind: Schema.Literal("helperFailed"),
  why: HelperFailure,
  at: Schema.String,
});
export const isFailure = Schema.is(Failed);

/**
 * Where a Codex sends what its helper is told, as the person reads it, or null for OpenAI itself.
 * `moved` stands where they agreed to another place of the same account before.
 */
export const HelperSends = Schema.Struct({
  place: Schema.NullOr(Schema.String),
  moved: Schema.optionalKey(Schema.Literal(true)),
});
export type HelperSends = typeof HelperSends.Type;

/** The helper waits for the person's yes to `to`, who would get the application's details. */
const Asks = Schema.Struct({
  kind: Schema.Literal("helperAsks"),
  to: Schema.String,
  sends: Schema.optionalKey(HelperSends),
  at: Schema.String,
});
export const isAsk = Schema.is(Asks);

/** The person's yes to `to`, which holds for as long as the application is kept. */
const Agreed = Schema.Struct({
  kind: Schema.Literal("helperAgreed"),
  to: Schema.String,
  at: Schema.String,
});
export const isYes = Schema.is(Agreed);

const Declined = Schema.Struct({ kind: Schema.Literal("helperDeclined"), at: Schema.String });
export const isNo = Schema.is(Declined);

/** Whom a helper still waits to be allowed to tell, or undefined once the person answered. */
export const asksFor = (saved: HelperEvents): string | undefined =>
  saved.some(isYes) || saved.some(isNo) ? undefined : saved.find(isAsk)?.to;

export interface NewHelperRun {
  readonly harness: string;
  readonly modelLabel?: string | undefined;
  /** What the helper was asked to do, which the feed shows. */
  readonly task?: string | undefined;
  /** The agent that does the work, as a run names its own. */
  readonly agent?: AgentUsed | undefined;
  /** Set where the person asked it, beside the runs, so no turn's end stops it. */
  readonly by?: "person" | undefined;
  /** Whom the person must agree to first. The helper waits as asking until then. */
  readonly asks?: string | undefined;
  /** Where a Codex that asks would send it. */
  readonly sends?: HelperSends | undefined;
  /** Whom the person agreed to as they asked. */
  readonly agreed?: string | undefined;
}

/** What a helper's run is saved with as it starts. */
export const givenTo = (
  { task, by, agent, asks, sends, agreed }: NewHelperRun,
  at: string,
): HelperEvents => [
  ...(task === undefined ? [] : [{ kind: "helperTask", task, at, ...(by && { by }) }]),
  ...(agent === undefined ? [] : [{ kind: "agentUsed" as const, ...agent, at }]),
  ...(asks === undefined ? [] : [{ kind: "helperAsks", to: asks, at, ...(sends && { sends }) }]),
  ...(agreed === undefined ? [] : [{ kind: "helperAgreed", to: agreed, at }]),
];

/**
 * What stops a helper: the person's Stop, their no before it started, the end of the turn that
 * asked it, or the app's quit.
 */
export type HelperStop = "byPerson" | "declined" | "stopped" | "appClosed";

/** The events that say what stopped a helper at `at`. */
export function stopOf(by: HelperStop, at: string): HelperEvents {
  // A quit is kept as the next start keeps a crash (resume.ts).
  if (by === "appClosed") return [{ kind: "ended", reason: "stopped", cutOff: "agent", at }];
  if (by !== "declined") return [{ kind: "ended", reason: by, at }];
  // A build that doesn't know the no shows a helper the person stopped.
  return [
    { kind: "helperDeclined", at },
    { kind: "ended", reason: "byPerson", at },
  ];
}
