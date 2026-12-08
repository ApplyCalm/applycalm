import { expect, test } from "bun:test";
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
