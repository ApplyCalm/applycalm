import { expect, test } from "bun:test";
import { Cause, Effect, Exit, Fiber } from "effect";
import { forcedEnd } from "../../src/main/forced-end.ts";

const nothing = async () => undefined;

/** An agent's programs that say when they are killed. */
const programs = (kill: () => Promise<void> = nothing) => ({
  started: () => undefined,
  look: nothing,
  kill,
});

/** Work whose harness never lets go once it is stopped. */
const stubborn = Effect.never.pipe(Effect.ensuring(Effect.never));

/** The exit of `fiber`, and nothing while it goes on. */
const exitOf = (fiber: Fiber.Fiber<unknown, unknown>) => Effect.runPromise(Fiber.await(fiber));

test("work that ends by itself ends as it would alone", async () => {
  const failure = new Error("The harness failed");
  const well = await Effect.runPromiseExit(forcedEnd(programs()).run(Effect.succeed("completed")));
  const badly = await Effect.runPromiseExit(forcedEnd(programs()).run(Effect.fail(failure)));
  expect(well).toEqual(Exit.succeed("completed"));
  expect(badly).toEqual(Exit.fail(failure));
});

test("a stop waits for work that lets go, and keeps a failure of its last steps", async () => {
  const letGo = Promise.withResolvers<void>();
  const failure = new Error("The folder stays");
  const last = Effect.andThen(
    Effect.promise(() => letGo.promise),
    Effect.die(failure),
  );
  const fiber = Effect.runFork(forcedEnd(programs()).run(Effect.never.pipe(Effect.ensuring(last))));
  const stopping = Effect.runPromise(Fiber.interrupt(fiber));
  await new Promise(setImmediate);
  const early = fiber.pollUnsafe();
  letGo.resolve();
  await stopping;
  const exit = await exitOf(fiber);
  expect(early).toBeUndefined();
  expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(true);
});

test("force kills the programs before the work is over, and once however often it is asked", async () => {
  const done: string[] = [];
  const work = forcedEnd(programs(async () => void done.push("killed")));
  const fiber = Effect.runFork(
    work.run(stubborn).pipe(Effect.ensuring(Effect.sync(() => done.push("over")))),
  );
  const stopping = Effect.runPromise(Fiber.interrupt(fiber));
  await Promise.all([work.force(), work.force()]);
  await stopping;
  const exit = await exitOf(fiber);
  expect(done).toEqual(["killed", "over"]);
  expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
});

test("a program the system does not end leaves no one waiting, and force says so", async () => {
  const failure = new Error("A program of the agent did not end");
  const work = forcedEnd(programs(() => Promise.reject(failure)));
  const fiber = Effect.runFork(work.run(stubborn));
  const stopping = Effect.runPromise(Fiber.interrupt(fiber));
  const outcome = await work.force().catch((error: unknown) => error);
  await stopping;
  expect(outcome).toBe(failure);
});
