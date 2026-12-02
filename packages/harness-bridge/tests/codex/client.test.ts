import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, PubSub, Schema } from "effect";
import { CLIENT_INFO, CodexGone, CodexRefused, initialize } from "../../src/codex/client.ts";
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

void test("the client passes on what Codex tells it without being asked", async () => {
  const told = await onSession("unknown-method", (client) =>
    Effect.gen(function* () {
      const events = yield* client.subscribe;
      yield* initialize(client, CLIENT_INFO);
      yield* Effect.ignore(client.request("applycalm/no-such-method", {}, Schema.Unknown));
      return yield* PubSub.take(events);
    }),
  );
  assert.equal(told.method, "remoteControl/status/changed");
});
