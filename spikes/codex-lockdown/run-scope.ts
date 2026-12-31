import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Effect, Queue } from "effect";
import type { V2TurnCompletedNotification } from "./codex-app-server/_generated/schema.gen.ts";

type Turn = V2TurnCompletedNotification["turn"];

export const completedTurns = <E>(stopped: Effect.Effect<never, E>) =>
  Effect.gen(function* () {
    const completed = yield* Queue.unbounded<Turn, E>();
    // Failing the queue lets the reader finish turns already sent before the process stopped.
    yield* Effect.forkScoped(
      stopped.pipe(Effect.catchCause((cause) => Queue.failCause(completed, cause))),
    );
    const complete = (turn: Turn) => Queue.offer(completed, turn).pipe(Effect.asVoid);
    const waitTurn = (turnId: string): Effect.Effect<Turn, E> =>
      Queue.take(completed).pipe(
        Effect.flatMap((turn) => (turn.id === turnId ? Effect.succeed(turn) : waitTurn(turnId))),
      );
    return { complete, waitTurn };
  });

export const runDirectory = (parent: string) =>
  Effect.acquireRelease(
    Effect.sync(() => mkdtempSync(join(parent, "codex-run-"))),
    (run) => Effect.sync(() => rmSync(run, { recursive: true, force: true })),
  );
