// What the agent asks the person before it acts, in a run with their own setup (ARCHITECTURE
// §3.3). The feed keeps that it asked and how that ended. The command, the paths and the words of
// the request stay in the main process's memory while it waits, and go with it.
import { Clock, Data, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { waitsFor } from "./attention.ts";
import { waitingApprovals } from "./page-waits.ts";
import { applicationOf } from "./questions.ts";
import type { ApprovalAnswer, ApprovalKind, RunEndNote } from "./run-events.ts";
import { append, atWork, changeStatus, endRun, rewriteEvents, runsOf } from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** What a request asks for, and the MCP server it came from when one asked. */
export interface ApprovalAsk {
  readonly asks: ApprovalKind;
  readonly server?: string;
}

/** The run has no request `number` that waits, as when the person answered it already. */
export class NoSuchApproval extends Data.TaggedError("NoSuchApproval")<{
  readonly number: number;
}> {}

/** Run `id` of `application`, which is one of its own runs. */
const runOf = (application: number, id: number) =>
  Effect.map(runsOf(application), (runs) => runs.find((run) => run.id === id));

/** Keeps that run `id` asks the person before it acts, and answers with the request's number there. */
export const askApproval = (id: number, { asks, server }: ApprovalAsk) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const asking = Effect.gen(function* () {
      yield* atWork(id);
      const application = yield* applicationOf(id);
      const run = yield* runOf(application, id);
      const before = (run?.events ?? []).filter((event) => event.kind === "approval").length;
      const number = before + (run?.hidden ?? 0) + 1;
      const from = server === undefined ? {} : { server };
      yield* append(id, [{ kind: "approval", number, asks, ...from, at }]);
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

/** Keeps how request `number` of run `id` ended. It takes one answer, while its run is at work. */
export const answerApproval = (id: number, number: number, answer: ApprovalAnswer) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const answering = Effect.gen(function* () {
      yield* atWork(id);
      const application = yield* applicationOf(id);
      const waiting = waitingApprovals(yield* runOf(application, id));
      if (!waiting.includes(number)) yield* new NoSuchApproval({ number });
      yield* append(id, [{ kind: "approvalAnswer", number, answer, at }]);
      yield* goesOn(application);
    });
    yield* sql.withTransaction(answering);
  });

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
