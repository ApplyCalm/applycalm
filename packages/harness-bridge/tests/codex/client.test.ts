import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Schema, Stream } from "effect";
import {
  CLIENT_INFO,
  CodexGone,
  CodexRefused,
  initialize,
  makeCodexClient,
  nextEvent,
  type Transport,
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

void test("an event Codex sent before it stopped is read first, and then why it stopped", async () => {
  const transport: Transport = {
    send: () => Effect.void,
    lines: Stream.make('{"method":"account/login/completed","params":{"success":true}}'),
  };
  const read = Effect.gen(function* () {
    const client = yield* makeCodexClient(transport);
    const events = yield* client.subscribe;
    const why = yield* client.stopped;
    const event = yield* nextEvent(client, events);
    return { event, why, last: yield* Effect.flip(nextEvent(client, events)) };
  });
  const { event, why, last } = await Effect.runPromise(Effect.scoped(read));
  assert.deepEqual(event, { method: "account/login/completed", params: { success: true } });
  assert.equal(last, why);
});
