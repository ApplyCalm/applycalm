// What the agent asks the person before it acts, in a run with their own setup (ARCHITECTURE
// §3.3). The feed keeps that it asked and how that ended. The command, the paths and the words of
// the request stay in the main process's memory while it waits, and go with it.
import { Clock, Data, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { waitsFor } from "./attention.ts";
import { whole } from "./messages.ts";
import { waitingApprovals } from "./page-waits.ts";
import { applicationOf } from "./questions.ts";
import type { ApprovalAnswer, ApprovalKind, RunEndNote, SuggestedJob } from "./run-events.ts";
import { append, atWork, changeStatus, endRun, rewriteEvents, runsOf } from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/**
 * What a request asks for, the MCP server it came from when one asked, the job it suggests and the
 * application its message is for.
 */
export interface ApprovalAsk {
  readonly asks: ApprovalKind;
  readonly server?: string;
  readonly job?: SuggestedJob;
  readonly to?: number;
}

/** The run has no request `number` that waits, as when the person answered it already. */
export class NoSuchApproval extends Data.TaggedError("NoSuchApproval")<{
  readonly number: number;
}> {}

/** Run `id` of `application`, which is one of its own runs. */
const runOf = (application: number, id: number) =>
  Effect.map(runsOf(application), (runs) => runs.find((run) => run.id === id));

/** Keeps that run `id` asks the person before it acts, and answers with the request's number there. */
export const askApproval = (id: number, { asks, ...about }: ApprovalAsk) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const asking = Effect.gen(function* () {
      yield* atWork(id);
      const application = yield* applicationOf(id);
      const run = yield* runOf(application, id);
      const before = (run?.events ?? []).filter((event) => event.kind === "approval").length;
      const number = before + (run?.hidden ?? 0) + 1;
      yield* append(id, [{ kind: "approval", number, asks, ...about, at }]);
      yield* changeStatus(application, "needs_you", ["in_progress"]);
      return number;
    });
    return yield* sql.withTransaction(asking);
  });

/** Lets the application of an answered request go on, unless it still waits on the person. */
const goesOn = (application: number) =>
  Effect.gen(function* () {
    const waits = yield* waitsFor(application);
    if (waits === undefined) yield* changeStatus(application, "in_progress", ["needs_you"]);
  });

type Ended = ApprovalAnswer | { readonly added: number };

/**
 * Keeps how request `number` of run `id` ended, with the application a yes `added` when it did. It
 * takes one answer, while its run is at work.
 */
export const answerApproval = (id: number, number: number, ended: Ended) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const answering = Effect.gen(function* () {
      yield* atWork(id);
      const application = yield* applicationOf(id);
      const waiting = waitingApprovals(yield* runOf(application, id));
      if (!waiting.includes(number)) yield* new NoSuchApproval({ number });
      const answer =
        typeof ended === "string" ? { answer: ended } : ({ answer: "allowed", ...ended } as const);
      yield* append(id, [{ kind: "approvalAnswer", number, ...answer, at }]);
      yield* goesOn(application);
    });
    yield* sql.withTransaction(answering);
  });

/**
 * Keeps the yes to request `number` of run `id`, which suggested an application, with what `add`
 * made, both or neither. The run then names it by its id alone, so its delete takes the name along.
 */
export const answerAdding = <E, R>(
  id: number,
  number: number,
  add: Effect.Effect<number, E, R>,
) => {
  const adding = Effect.gen(function* () {
    const added = yield* add;
    yield* answerApproval(id, number, { added });
    yield* rewriteEvents(id, (event) => {
      if (event.kind !== "approval" || event.number !== number) return event;
      const { job: _, ...asked } = event;
      return asked;
    });
    return added;
  });
  return whole(adding);
};

/** Keeps the yes to request `number` of run `id` with the message `send` keeps, both or neither. */
export const answerSending = <A, E, R>(id: number, number: number, send: Effect.Effect<A, E, R>) =>
  whole(Effect.tap(send, () => answerApproval(id, number, "allowed")));

/** Corrects the yes kept for request `number` of run `id`, when its agent was gone before it came. */
export const yesNotHeard = (id: number, number: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const unheard = rewriteEvents(id, (event) =>
      event.kind === "approvalAnswer" && event.number === number
        ? { ...event, answer: "unanswered" }
        : event,
    );
    yield* sql.withTransaction(unheard);
  });

/**
 * Ends the turn run `id` holds, as `endRun` does. What it still asked the person goes unanswered
 * first, as its agent is gone, so no application waits on a request nobody can answer.
 */
export const endTurn = (id: number, state: "ended" | "failed", note?: RunEndNote) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const ending = Effect.gen(function* () {
      const application = yield* applicationOf(id);
      const waiting = waitingApprovals(yield* runOf(application, id));
      const ended = { kind: "approvalAnswer", answer: "unanswered", at } as const;
      if (waiting.length > 0) {
        yield* append(
          id,
          waiting.map((number) => ({ ...ended, number })),
        );
        yield* goesOn(application);
      }
      yield* endRun(id, state, note);
    });
    yield* sql.withTransaction(ending);
  });
