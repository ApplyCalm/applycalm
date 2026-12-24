import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startCodex } from "@applycalm/harness-bridge/codex/process";
import { Cause, Effect, Exit, Fiber } from "effect";
import { forcedEnd } from "../../src/main/forced-end.ts";
import { pidsOnce, plantAgent } from "../stubborn-agent.ts";

const nothing = async () => undefined;

/** An agent's programs that say when they are killed. */
const programs = (kill: () => Promise<void> = nothing) => ({
  started: () => undefined,
  look: nothing,
  endLeft: nothing,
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

const runs = (pid: number): boolean => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

/** Runs `body` with a program Codex's client runs, which ignores its stop, and removes it after. */
async function withStubborn(
  body: (at: string, codex: ReturnType<typeof startCodex>) => Promise<void>,
) {
  const folder = mkdtempSync(join(tmpdir(), "forced-end-"));
  try {
    const at = join(folder, "pids");
    mkdirSync(at);
    const program = plantAgent(at, process.execPath);
    await body(at, startCodex({ program, args: [], cwd: folder, env: {} }));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test("a stop whose harness had to kill its program ends what that program left running", () =>
  withStubborn(async (at, codex) => {
    const work = forcedEnd();
    const fiber = Effect.runFork(work.run(Effect.scoped(Effect.andThen(codex, Effect.never))));
    const pids = await pidsOnce(at);
    work.look();
    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(pids.filter(runs)).toEqual([]);
  }));

test("work that fails with no stop, and whose program had to be killed, leaves none of its group", () =>
  withStubborn(async (at, codex) => {
    const failure = new Error("The agent has a tool it should not have");
    const pids = Promise.withResolvers<readonly number[]>();
    const breaks = Effect.promise(async () => pids.resolve(await pidsOnce(at)));
    const work = Effect.andThen(Effect.andThen(codex, breaks), Effect.fail(failure));
    const exit = await Effect.runPromiseExit(forcedEnd().run(Effect.scoped(work)));
    expect(exit).toEqual(Exit.fail(failure));
    // Nothing looked before the end, so the one in a session of its own is not known.
    const [agent, beside] = await pids.promise;
    expect([agent, beside].filter((pid) => pid !== undefined && runs(pid))).toEqual([]);
  }));

test("a program the system does not end leaves no one waiting, and force says so", async () => {
  const failure = new Error("A program of the agent did not end");
  const work = forcedEnd(programs(() => Promise.reject(failure)));
  const fiber = Effect.runFork(work.run(stubborn));
  const stopping = Effect.runPromise(Fiber.interrupt(fiber));
  const outcome = await work.force().catch((error: unknown) => error);
  await stopping;
  expect(outcome).toBe(failure);
});
