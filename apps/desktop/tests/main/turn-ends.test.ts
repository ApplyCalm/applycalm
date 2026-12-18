import { expect, test } from "bun:test";
import { setImmediate } from "node:timers/promises";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Effect, Layer } from "effect";
import { turnEnds } from "../../src/main/turn-ends.ts";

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
  const failed = Promise.withResolvers<void>();
  const failure = new Error("Failed to close tools");
  const tools = await serveTools(
    Layer.effectDiscard(
      Effect.addFinalizer(() =>
        Effect.sync(() => {
          failed.resolve();
          throw failure;
        }),
      ),
    ),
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
  ends.keep(fiber, { over, tools });
  const done: string[] = [];
  const stop = ends.stop(fiber).finally(() => done.push("stop"));
  const close = ends.close(fiber).finally(() => done.push("close"));
  const results = Promise.allSettled([stop, close]);
  await failed.promise;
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
