// A turn Codex ends as failed fails with what Codex said of why, as T3 Code shows a provider's
// failure: the person reads Codex's words where the feed said only that the turn stopped (gap
// review of 2026-12-13, finding 22). The recorded locked turn plays back, ended as failed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Cause, Effect, Exit, Option, Schema } from "effect";
import { CodexGone, CodexRefused, makeCodexClient } from "../../src/codex/client.ts";
import { lockedAnswer } from "../../src/codex/lockdown.ts";
import { providerAt } from "../../src/codex/provider.ts";
import { lockThread, runTurn, turnStartParams } from "../../src/codex/session.ts";
import { CodexTurnFailed } from "../../src/codex/turn-failure.ts";
import { REQUEST, STAND_INS } from "../../scripts/codex/lockdown-run.ts";
import { codexError } from "./items.ts";
import { readSession, replaySession } from "./replay.ts";

const ADDRESS = `http://${STAND_INS.modelHost}/v1`;
const THREAD = {
  ...REQUEST,
  cwd: `${STAND_INS.root}/run`,
  server: {
    url: `http://${STAND_INS.toolHost}/mcp`,
    authorization: STAND_INS.authorization,
    toolTimeoutSec: 60,
  },
  confirmedProvider: Effect.runSync(providerAt({ name: null, address: ADDRESS })),
};
const COMPLETED = '"status":"completed","error":null';

/** The recorded turn, with Codex's `said` before it ends as `status` with `error`. */
function endedAs(status: string, error: unknown, said: readonly ReturnType<typeof codexError>[]) {
  const session = readSession("locked-turn");
  const ends = session.findIndex(({ message }) =>
    JSON.stringify(message).includes('"method":"turn/completed"'),
  );
  const end = session[ends];
  assert.ok(end !== undefined && JSON.stringify(end.message).includes(COMPLETED));
  const ended = JSON.stringify(end.message).replace(
    COMPLETED,
    `"status":${JSON.stringify(status)},"error":${JSON.stringify(error)}`,
  );
  const message: unknown = JSON.parse(ended);
  return [...session.slice(0, ends), ...said, { ...end, message }, ...session.slice(ends + 1)];
}

/** How the turn of `session` ended: Codex's status, or the words it failed with. */
const runOf = (session: ReturnType<typeof endedAs>) =>
  Effect.runPromiseExit(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession(session);
        const client = yield* makeCodexClient(replay.transport, lockedAnswer);
        const threadId = yield* lockThread(client, THREAD);
        const status = yield* runTurn(client, turnStartParams(threadId, STAND_INS.task));
        yield* replay.finished;
        return status;
      }),
    ),
  ).then((exit) => {
    if (Exit.isSuccess(exit)) return { status: exit.value };
    const error = Cause.findErrorOption(exit.cause);
    if (Option.isSome(error) && error.value instanceof CodexTurnFailed)
      return { said: error.value.message };
    throw Cause.squash(exit.cause);
  });

const turnError = (message: string, additionalDetails: string | null = null) => ({
  message,
  codexErrorInfo: null,
  additionalDetails,
  misalignment: null,
});

void test("a failed turn fails with the error Codex gave last without trying again, its details first", async () => {
  const said = [
    codexError({ message: "Reconnecting... 1/5", additionalDetails: "stream closed" }, true),
    codexError(
      { message: "Another turn's error.", additionalDetails: null },
      false,
      "another-turn",
    ),
    codexError(
      {
        message: "The model is at capacity.",
        additionalDetails: "  Selected model is at capacity. Please try a different model.  ",
      },
      false,
    ),
  ];
  const ended = endedAs("failed", turnError("The model is at capacity."), said);
  assert.deepEqual(await runOf(ended), {
    said: "Selected model is at capacity. Please try a different model.",
  });
});

void test("with no error before it, a failed turn fails with the error it ends with", async () => {
  const retried = codexError({ message: "Reconnecting... 1/5", additionalDetails: null }, true);
  const ended = endedAs("failed", turnError(" Quota exceeded. Check your plan. "), [retried]);
  assert.deepEqual(await runOf(ended), { said: "Quota exceeded. Check your plan." });
});

void test("a failed turn that says nothing, and an interrupted one, end with Codex's status as before", async () => {
  assert.deepEqual(await runOf(endedAs("failed", null, [])), { status: "failed" });
  assert.deepEqual(await runOf(endedAs("failed", turnError("  "), [])), { status: "failed" });
  assert.deepEqual(await runOf(endedAs("interrupted", null, [])), { status: "interrupted" });
});

void test("the latest error Codex did not try again stands, though it says nothing, so the turn's own words show", async () => {
  const said = [
    codexError({ message: "The model is at capacity.", additionalDetails: null }, false),
    codexError({ message: "", additionalDetails: null }, false),
  ];
  const ended = endedAs("failed", turnError("Quota exceeded."), said);
  assert.deepEqual(await runOf(ended), { said: "Quota exceeded." });
});

void test("a turn that ends with other words than the error before it fails with its own message, without its details", async () => {
  const said = [
    codexError(
      { message: "The model is at capacity.", additionalDetails: "Selected model is at capacity." },
      false,
    ),
  ];
  const error = turnError("Quota exceeded.", '{"error":{"code":"insufficient_quota"}}');
  assert.deepEqual(await runOf(endedAs("failed", error, said)), { said: "Quota exceeded." });
});

/** The recording, cut off just before ApplyCalm asks `turn/start`, as when Codex exits first. */
function cutBeforeTurnStart() {
  const session = readSession("locked-turn");
  const asked = session.findIndex(
    (line) =>
      line.from === "applycalm" && JSON.stringify(line.message).includes('"method":"turn/start"'),
  );
  assert.ok(asked > 0, "the recording asks turn/start");
  return session.slice(0, asked);
}

void test("a turn whose Codex stopped before it had the task never says it starts", async () => {
  let starts = 0;
  const heard = {
    started: () => {
      starts += 1;
    },
  };
  const stopped = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession(cutBeforeTurnStart());
        const client = yield* makeCodexClient(replay.transport, lockedAnswer);
        const threadId = yield* lockThread(client, THREAD);
        yield* client.stopped;
        const params = turnStartParams(threadId, STAND_INS.task);
        return yield* Effect.flip(runTurn(client, params, heard));
      }),
    ),
  );
  assert.ok(stopped instanceof CodexGone, String(stopped));
  assert.equal(starts, 0);
});

/** The recording to ApplyCalm's `turn/start`, which Codex refuses, as it refuses an unknown effort. */
function refusedTurnStart() {
  const cut = cutBeforeTurnStart();
  const asked = readSession("locked-turn")[cut.length];
  assert.ok(asked !== undefined);
  const { id } = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.Number }))(asked.message);
  const refusal = { id, error: { code: -32600, message: "unknown variant `extreme`" } };
  return [...cut, asked, { from: "codex" as const, message: refusal }];
}

void test("a turn whose Codex refused the task never says it starts", async () => {
  let starts = 0;
  const heard = {
    started: () => {
      starts += 1;
    },
  };
  const refused = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession(refusedTurnStart());
        const client = yield* makeCodexClient(replay.transport, lockedAnswer);
        const threadId = yield* lockThread(client, THREAD);
        const params = turnStartParams(threadId, STAND_INS.task);
        return yield* Effect.flip(runTurn(client, params, heard));
      }),
    ),
  );
  assert.ok(refused instanceof CodexRefused, String(refused));
  assert.equal(starts, 0);
});
