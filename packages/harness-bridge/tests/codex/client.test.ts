import assert from "node:assert/strict";
import { test } from "node:test";
import { Deferred, Effect, Fiber, Schema, Stream } from "effect";
import {
  CLIENT_INFO,
  CodexGone,
  CodexRefused,
  initialize,
  makeCodexClient,
  nextEvent,
} from "../../src/codex/client.ts";
import { onSession } from "./replay.ts";

void test("the client makes the handshake Codex 0.173.0 recorded, and reads its answer", async () => {
  const answer = await onSession("handshake", (client) => initialize(client, CLIENT_INFO));
  assert.equal(answer.platformFamily, "unix");
  // Codex names itself first, then the client and its version.
  assert.match(answer.userAgent, /^applycalm\/0\.173\.0 .*\(applycalm; 0\.0\.1\)$/);
});

void test("Codex's error answer fails the request, with the method and Codex's message", async () => {
  const refused = await onSession("unknown-method", (client) =>
    Effect.flip(
      initialize(client, CLIENT_INFO).pipe(
        Effect.andThen(client.request("applycalm/no-such-method", {}, Schema.Unknown)),
      ),
    ),
  );
  assert.ok(refused instanceof CodexRefused, String(refused));
  assert.equal(refused.method, "applycalm/no-such-method");
  assert.equal(refused.code, -32600);
  assert.match(refused.message, /Invalid request: unknown variant/);
  assert.match(refused.message, /applycalm\/no-such-method/);
});

void test("the client says when Codex stops, and a request after that fails with the reason", async () => {
  const [why, gone] = await onSession("unknown-method", (client) =>
    initialize(client, CLIENT_INFO).pipe(
      Effect.andThen(Effect.ignore(client.request("applycalm/no-such-method", {}, Schema.Unknown))),
      Effect.andThen(client.stopped),
      Effect.andThen((reason) =>
        Effect.map(Effect.flip(client.request("config/read", {}, Schema.Unknown)), (failure) => [
          reason,
          failure,
        ]),
      ),
    ),
  );
  assert.ok(why instanceof CodexGone, String(why));
  assert.match(why.message, /its output ended/);
  assert.equal(gone, why);
});

const DONE = { method: "account/login/completed", params: { success: true } };

void test("an event Codex sent as it stopped is read, whenever the read starts, and then why it stopped", async () => {
  // The first read waits for the event, and the last one starts once the client knows of the stop.
  for (const turns of [0, 1, 2, 3, "stopped"] as const) {
    const read = Effect.gen(function* () {
      const sends = yield* Deferred.make<void>();
      const line = Effect.as(Deferred.await(sends), JSON.stringify(DONE));
      const transport = { send: () => Effect.void, lines: Stream.fromEffect(line) };
      const client = yield* makeCodexClient(transport);
      const events = yield* client.subscribe;
      const later =
        turns === "stopped"
          ? Effect.asVoid(client.stopped)
          : Effect.asVoid(Effect.forEach(Array.from({ length: turns }), () => Effect.yieldNow));
      const reading = yield* Effect.forkChild(Effect.andThen(later, nextEvent(client, events)));
      yield* Effect.yieldNow;
      yield* Deferred.succeed(sends, undefined);
      const event = yield* Fiber.join(reading);
      const last = yield* Effect.flip(nextEvent(client, events));
      return { event, last, why: yield* client.stopped };
    });
    const { event, last, why } = await Effect.runPromise(Effect.scoped(read));
    assert.deepEqual(event, DONE, `a read after: ${turns}`);
    assert.equal(last, why);
  }
});
