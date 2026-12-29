import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { setImmediate } from "node:timers/promises";
import { serveTools, type ToolServer } from "@applycalm/harness-bridge/tools/server";
import { Cause, Effect, Exit, Fiber, Layer } from "effect";
import { forcedEnd } from "../../src/main/forced-end.ts";
import { PATIENCE_MS, turnEnds } from "../../src/main/turn-ends.ts";

test("a stop ends the turn for its tools while its harness still lets go of Codex", async () => {
  const ends = turnEnds();
  const over = new AbortController();
  const tools = await serveTools(Layer.empty);
  const call = () =>
    fetch(tools.url, { method: "POST", headers: { authorization: tools.authorization } }).then(
      () => "answered",
      () => "refused",
    );
  const letGo = Promise.withResolvers<void>();
  // The harness lets go of Codex only once Codex has exited, which may take up to 3 s.
  const fiber = Effect.runFork(
    Effect.never.pipe(Effect.ensuring(Effect.promise(() => letGo.promise))),
  );
  ends.keep(fiber, { over, tools });
  const before = await call();
  const stopping = ends.stop(fiber);
  const whileHeld = { ended: over.signal.aborted, call: await call() };
  letGo.resolve();
  await stopping;
  await tools.stop();
  expect(before).toBe("answered");
  expect(whileHeld).toEqual({ ended: true, call: "refused" });
  expect(fiber.pollUnsafe()).toBeDefined();
});

test("a tool shutdown failure reaches Stop and cleanup only after the harness exits", async () => {
  const ends = turnEnds();
  const failure = new Error("Failed to close tools");
  const tools = await serveTools(
    Layer.effectDiscard(Effect.addFinalizer(() => Effect.die(failure))),
  );
  const reply = await fetch(tools.url, {
    method: "POST",
    headers: { authorization: tools.authorization },
  });
  await reply.arrayBuffer();
  const letGo = Promise.withResolvers<void>();
  const fiber = Effect.runFork(
    Effect.never.pipe(Effect.ensuring(Effect.promise(() => letGo.promise))),
  );
  const over = new AbortController();
  const closed = Promise.withResolvers<void>();
  ends.keep(fiber, { over, tools: { ...tools, stop: () => tools.stop().finally(closed.resolve) } });
  const done: string[] = [];
  const stop = ends.stop(fiber).finally(() => done.push("stop"));
  const close = ends.close(fiber).finally(() => done.push("close"));
  const results = Promise.allSettled([stop, close]);
  await closed.promise;
  // Let the rejection reach any callers that did not wait for the harness.
  await setImmediate();
  const early = [...done];
  const held = fiber.pollUnsafe();
  letGo.resolve();
  const outcomes = await results;
  expect(over.signal.aborted).toBe(true);
  expect(held).toBeUndefined();
  expect(early).toEqual([]);
  expect(fiber.pollUnsafe()).toBeDefined();
  for (const outcome of outcomes) {
    expect(outcome.status).toBe("rejected");
    if (outcome.status === "rejected") expect(outcome.reason).toBe(failure);
  }
});

test("a stop of a fiber kept with no turn still stops it", async () => {
  const fiber = Effect.runFork(Effect.never);
  await turnEnds().stop(fiber);
  expect(fiber.pollUnsafe()).toBeDefined();
});

test("a stop of a turn with no tools, as a search turn has none, ends it for whoever listens", async () => {
  const ends = turnEnds();
  const over = new AbortController();
  const fiber = Effect.runFork(Effect.never);
  ends.keep(fiber, { over });
  await ends.stop(fiber);
  expect(over.signal.aborted).toBe(true);
  expect(fiber.pollUnsafe()).toBeDefined();
});

/** A turn at work whose harness lets go only once `letGo` resolves, and what happened to it. */
function stubborn(
  kill?: () => Promise<void>,
  tools?: ToolServer,
  endLeft = async (): Promise<void> => undefined,
) {
  const ends = turnEnds();
  const letGo = Promise.withResolvers<void>();
  const heard: string[] = [];
  const work = forcedEnd({
    started: () => undefined,
    look: async () => undefined,
    endLeft,
    kill: kill ?? (async () => void heard.push("killed")),
  });
  const harness = Effect.never.pipe(Effect.ensuring(Effect.promise(() => letGo.promise)));
  const fiber = Effect.runFork(work.run(harness));
  const changed = () => void heard.push("changed");
  ends.keep(fiber, { over: new AbortController(), work, changed, tools });
  return { ends, fiber, heard, letGo };
}

beforeEach(() => void jest.useFakeTimers());
const servers: ToolServer[] = [];
afterEach(async () => {
  jest.useRealTimers();
  await Promise.all(servers.splice(0).map((server) => server.stop()));
});

/** Tools whose stop never ends for a turn. Their real server stops once the test is over. */
async function neverStop(): Promise<ToolServer> {
  const server = await serveTools(Layer.empty);
  servers.push(server);
  return { ...server, stop: () => new Promise<void>(() => {}) };
}

test("a turn that does not answer its stop is told of after a while, and ends once the person forces it", async () => {
  const { ends, fiber, heard } = stubborn();
  const stopped = ends.stop(fiber);
  const atOnce = [...heard];
  jest.advanceTimersByTime(PATIENCE_MS - 1);
  const early = ends.ignoresStop(fiber);
  jest.advanceTimersByTime(1);
  const late = ends.ignoresStop(fiber);
  // A second press while the first still ends it changes nothing.
  await Promise.all([ends.force(fiber), ends.force(fiber), stopped]);
  expect({ atOnce, early, late, heard }).toEqual({
    atOnce: ["changed"],
    early: false,
    late: true,
    heard: ["changed", "changed", "killed"],
  });
  expect(fiber.pollUnsafe()).toBeDefined();
  expect(ends.ignoresStop(fiber)).toBe(false);
});

test("a turn that does not answer its stop is told of no more once it ends by itself", async () => {
  const { ends, fiber, heard, letGo } = stubborn();
  const stopped = ends.stop(fiber);
  letGo.resolve();
  await stopped;
  jest.advanceTimersByTime(PATIENCE_MS);
  expect(heard).toEqual(["changed"]);
  expect(ends.ignoresStop(fiber)).toBe(false);
});

test("a turn that does not answer its stop is forced by itself where no one can press Force stop, as in a quit or a handover", async () => {
  const quit = stubborn();
  const next = stubborn();
  const stops = [quit.ends.stop(quit.fiber, "alone"), next.ends.stopForHandover(next.fiber)];
  jest.advanceTimersByTime(PATIENCE_MS);
  await Promise.all(stops);
  expect([quit.heard, next.heard]).toEqual([
    ["changed", "killed"],
    ["changed", "killed"],
  ]);
});

test("a turn that does not answer its stop is forced at once when the app quits after it had its time", async () => {
  const { ends, fiber, heard } = stubborn();
  const stopped = ends.stop(fiber);
  jest.advanceTimersByTime(PATIENCE_MS);
  await Promise.all([ends.stop(fiber, "alone"), stopped]);
  expect(heard).toEqual(["changed", "changed", "killed"]);
});

test("a turn its own tools stopped, whose Stop no one pressed, forces itself", async () => {
  const { ends, fiber, heard } = stubborn();
  ends.requestStop(fiber);
  jest.advanceTimersByTime(PATIENCE_MS);
  await ends.close(fiber);
  expect(heard).toEqual(["changed", "killed"]);
});

test("a stop whose sweep fails keeps the turn as stopped, and whoever stopped it hears why", async () => {
  const failure = new Error("A program of the agent did not end");
  const { ends, fiber, letGo } = stubborn(undefined, undefined, () => Promise.reject(failure));
  const stopped = ends.stop(fiber).catch((error: unknown) => error);
  letGo.resolve();
  const outcome = await stopped;
  const exit = fiber.pollUnsafe();
  expect(outcome).toBe(failure);
  expect(exit && Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
});

test("a stop tells of a program that did not end though the tools did not close either", async () => {
  const [tools, sweep] = [new Error("Failed to close tools"), new Error("A program did not end")];
  const ends = turnEnds();
  const work = forcedEnd({
    started: () => undefined,
    look: async () => undefined,
    endLeft: () => Promise.reject(sweep),
    kill: async () => undefined,
  });
  const fiber = Effect.runFork(work.run(Effect.never));
  const server = await serveTools(Layer.empty);
  const failing = { ...server, stop: () => server.stop().then(() => Promise.reject(tools)) };
  ends.keep(fiber, { over: new AbortController(), tools: failing, work });
  const stop = ends.stop(fiber);
  for (const outcome of await Promise.allSettled([stop, ends.close(fiber)]))
    expect(outcome).toMatchObject({ status: "rejected", reason: { errors: [tools, sweep] } });
});

test("a turn that ends by itself but whose sweep fails says why as it closes", async () => {
  const failure = new Error("A program of the agent did not end");
  const ends = turnEnds();
  const work = forcedEnd({
    started: () => undefined,
    look: async () => undefined,
    endLeft: () => Promise.reject(failure),
    kill: async () => undefined,
  });
  const fiber = Effect.runFork(work.run(Effect.succeed("completed")));
  ends.keep(fiber, { over: new AbortController(), work });
  const exit = await Effect.runPromise(Fiber.await(fiber));
  const closed = await ends.close(fiber).catch((error: unknown) => error);
  expect(exit).toEqual(Exit.succeed("completed"));
  expect(closed).toBe(failure);
});

test("a turn that does not answer its stop ends for the person though a program stays, and whoever forced it hears why", async () => {
  const failure = new Error("A program of the agent did not end");
  const { ends, fiber } = stubborn(() => Promise.reject(failure));
  const stopped = ends.stop(fiber).catch((error: unknown) => error);
  const forced = await ends.force(fiber).catch((error: unknown) => error);
  expect([forced, await stopped]).toEqual([failure, failure]);
  expect(fiber.pollUnsafe()).toBeDefined();
});

test("a turn whose harness lets go only after its time ends though its tools never close", async () => {
  const { ends, fiber, heard, letGo } = stubborn(undefined, await neverStop());
  const stopped = ends.stop(fiber);
  jest.advanceTimersByTime(PATIENCE_MS);
  letGo.resolve();
  await stopped;
  // The harness let go by itself, so what it left running stays.
  expect(heard).toEqual(["changed", "changed"]);
  expect(ends.ignoresStop(fiber)).toBe(false);
});

test("a turn that does not answer its stop ends though its tools never close", async () => {
  const { ends, fiber, letGo } = stubborn();
  const work = forcedEnd({
    started: () => undefined,
    look: async () => undefined,
    endLeft: async () => undefined,
    kill: async () => undefined,
  });
  const tools = await neverStop();
  ends.keep(fiber, { over: new AbortController(), work, tools });
  letGo.resolve();
  const stopped = ends.stop(fiber);
  await Effect.runPromise(Fiber.await(fiber));
  jest.advanceTimersByTime(PATIENCE_MS);
  await stopped;
  expect(ends.ignoresStop(fiber)).toBe(false);
});
