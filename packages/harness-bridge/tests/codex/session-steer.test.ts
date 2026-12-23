// The person's words sent into a turn of Codex at work, on a client that answers as Codex does.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, PubSub, Schema } from "effect";
import { type CodexClient, type CodexEvent, CodexGone } from "../../src/codex/client.ts";
import { runTurn, turnStartParams } from "../../src/codex/session.ts";
import type { Steer } from "../../src/steer.ts";

const WORDS = "I can start in March.";
const ended = {
  method: "turn/completed",
  params: { turn: { id: "turn-1", status: "completed", error: null } },
};
const userMessage = (clientId: string | null) => ({
  method: "item/completed",
  params: { turnId: "turn-1", item: { type: "userMessage", id: "item-1", clientId, content: [] } },
});
const Sent = Schema.Struct({ clientUserMessageId: Schema.String });

// Without the words the client waits for good, so the end of a test stops its turn too.
const LIMIT = { timeout: 20_000 };

/** Runs a turn sent the words as it starts, with what Codex says once it has them. */
async function steered(
  signal: AbortSignal,
  then: (id: string) => readonly CodexEvent[],
  refuses = false,
) {
  const asked: unknown[] = [];
  const events = Effect.runSync(PubSub.unbounded<CodexEvent>());
  const client: CodexClient = {
    request: (method, params, schema) =>
      Effect.gen(function* () {
        if (method === "turn/start")
          return yield* Schema.decodeUnknownEffect(schema)({ turn: { id: "turn-1" } });
        asked.push({ method, params });
        const { clientUserMessageId } = yield* Schema.decodeUnknownEffect(Sent)(params);
        yield* PubSub.publishAll(events, then(clientUserMessageId));
        if (refuses) return yield* new CodexGone({ message: "no active turn to steer" });
        return yield* Schema.decodeUnknownEffect(schema)({ turnId: "turn-1" });
      }),
    notify: () => Effect.void,
    stopped: Effect.never,
    subscribe: PubSub.subscribe(events),
  };
  let got: ReturnType<Steer> | undefined;
  const takesWords = (steer: Steer) => {
    got = steer(WORDS);
  };
  const end = await Effect.runPromise(
    runTurn(client, turnStartParams("thread-1", "Fill the form."), { takesWords }),
    { signal },
  );
  return { end, at: await got, asked };
}

void test(
  "Codex gets the words in the turn at work, and they count as told once its thread holds them",
  LIMIT,
  async ({ signal }) => {
    const ids: string[] = [];
    const { end, at, asked } = await steered(signal, (id) => {
      ids.push(id);
      return [userMessage(null), userMessage(id), ended];
    });
    assert.equal(end, "completed");
    assert.equal(typeof at, "number");
    assert.deepEqual(asked, [
      {
        method: "turn/steer",
        params: {
          threadId: "thread-1",
          clientUserMessageId: ids[0],
          expectedTurnId: "turn-1",
          input: [{ type: "text", text: WORDS }],
        },
      },
    ]);
  },
);

void test(
  "words Codex took are not told while its thread shows others alone or none",
  LIMIT,
  async ({ signal }) => {
    for (const shown of [[], [userMessage(null)], [userMessage("another-message")]]) {
      const { end, at } = await steered(signal, () => [...shown, ended]);
      assert.deepEqual([end, at], ["completed", undefined]);
    }
  },
);

void test(
  "words Codex refuses are not told, and the turn goes on to its end",
  LIMIT,
  async ({ signal }) => {
    const { end, at } = await steered(signal, () => [ended], true);
    assert.deepEqual([end, at], ["completed", undefined]);
  },
);
