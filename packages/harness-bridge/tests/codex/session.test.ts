import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { makeCodexClient } from "../../src/codex/client.ts";
import { lockedAnswer, ProviderNotConfirmed } from "../../src/codex/lockdown.ts";
import { lockThread, runTurn, type ThreadRequest } from "../../src/codex/session.ts";
import { REQUEST, STAND_INS } from "../../scripts/codex/lockdown-run.ts";
import { onSession, readSession, replaySession } from "./replay.ts";

// The thread the record script started, with the stand-in values the recording holds.
const ADDRESS = `http://${STAND_INS.modelHost}/v1`;
const THREAD: ThreadRequest = {
  ...REQUEST,
  cwd: `${STAND_INS.root}/run`,
  server: {
    url: `http://${STAND_INS.toolHost}/mcp`,
    authorization: STAND_INS.authorization,
    toolTimeoutSec: 60,
  },
  confirmedProvider: { name: null, address: ADDRESS },
};

// The recording was written only after the record script found every canary out of the model's
// requests. A client that sends anything else, in any order, fails the replay.
void test("a locked thread starts as recorded, and its turn runs ApplyCalm's tool", async () => {
  const status = await onSession(
    "locked-turn",
    (client) =>
      lockThread(client, THREAD).pipe(
        Effect.flatMap((threadId) => runTurn(client, threadId, STAND_INS.task)),
      ),
    lockedAnswer,
  );
  assert.equal(status, "completed");
});

void test("no thread starts when the person's Codex sends runs to an address they did not confirm", async () => {
  const refused = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession(readSession("locked-turn"));
        const client = yield* makeCodexClient(replay.transport, lockedAnswer);
        const unconfirmed = { ...THREAD, confirmedProvider: { name: null, address: "elsewhere" } };
        return yield* Effect.flip(lockThread(client, unconfirmed));
      }),
    ),
  );
  assert.ok(refused instanceof ProviderNotConfirmed, String(refused));
  assert.equal(refused.address, ADDRESS);
});
