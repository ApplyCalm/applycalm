// An agent's work that a force stop can end, whatever its harness still waits for: the programs the
// harness started are killed, and the work is over even if the harness never lets go.
import { TurnPrograms } from "@applycalm/harness-bridge/turn-programs";
import { Effect, Exit, Fiber } from "effect";
import { type AgentPrograms, agentPrograms } from "./agent-programs.ts";

export interface ForcedEnd {
  /** Notes which programs the work runs as it is told to stop, before any of them ends. */
  readonly look: () => void;
  /** Runs `work`, which an interrupt ends as it ends any other, and `force` ends at once. */
  readonly run: <A, E>(work: Effect.Effect<A, E>) => Effect.Effect<A, E>;
  /** Kills every program the work started, and ends the work. A second call waits for the first. */
  readonly force: () => Promise<void>;
  /** Kept once the work was ended by force. */
  readonly forced: Promise<void>;
}

export function forcedEnd(programs: AgentPrograms = agentPrograms()): ForcedEnd {
  const forced = Promise.withResolvers<void>();
  let forcing: Promise<void> | undefined;
  const run = <A, E>(work: Effect.Effect<A, E>) =>
    Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        const inner = Effect.runFork(Effect.provideService(work, TurnPrograms, programs));
        const ended = yield* Effect.exit(restore(Fiber.await(inner)));
        if (Exit.isSuccess(ended)) return yield* ended.value;
        // The work ends as its harness lets go, so a failure as it stops still says why it ended.
        const stopped = Effect.runPromise(
          Effect.andThen(Fiber.interrupt(inner), Fiber.await(inner)),
        );
        const over = forced.promise.then(() => Exit.interrupt());
        return yield* yield* Effect.promise(() => Promise.race([stopped, over]));
      }),
    );
  const force = async () => {
    try {
      await programs.kill();
    } finally {
      // The person goes on even if the system could not end a program, which the caller hears of.
      forced.resolve();
    }
  };
  return {
    run,
    look: () => {
      // `force` looks again, and fails if it cannot.
      programs.look().catch(() => undefined);
    },
    force: () => (forcing ??= force()),
    forced: forced.promise,
  };
}
