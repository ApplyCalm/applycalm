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
  /** Answers once what a killed agent left running has ended too, and fails when it did not. */
  readonly swept: () => Promise<void>;
  /** Kept once the work was ended by force. */
  readonly forced: Promise<void>;
}

export function forcedEnd(programs: AgentPrograms = agentPrograms()): ForcedEnd {
  const forced = Promise.withResolvers<void>();
  let forcing: Promise<void> | undefined;
  let sweeping: Promise<void> | undefined;
  let over = false;
  // The work ended as it did, whatever comes of this, so `swept` tells of a failure.
  const sweep = async () => {
    sweeping = programs.endLeft();
    await sweeping.catch(() => undefined);
    over = true;
  };
  const run = <A, E>(work: Effect.Effect<A, E>) =>
    Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        const inner = Effect.runFork(Effect.provideService(work, TurnPrograms, programs));
        const ended = yield* Effect.exit(restore(Fiber.await(inner)));
        if (Exit.isSuccess(ended)) {
          // A harness also kills an agent that breaks its lockdown, with no stop.
          yield* Effect.promise(sweep);
          return yield* ended.value;
        }
        // The work ends as its harness lets go, so a failure as it stops still says why it ended.
        const stop = Effect.andThen(Fiber.interrupt(inner), Fiber.await(inner));
        const stopped = Effect.runPromise(stop).then(async (exit) => {
          await sweep();
          return exit;
        });
        const cut = forced.promise.then(() => Exit.interrupt());
        return yield* yield* Effect.promise(() => Promise.race([stopped, cut]));
      }),
    );
  const force = async () => {
    try {
      // Work that is over let go by itself, and only its tools may still be open.
      if (!over) await programs.kill();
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
    swept: async () => sweeping,
    forced: forced.promise,
  };
}
