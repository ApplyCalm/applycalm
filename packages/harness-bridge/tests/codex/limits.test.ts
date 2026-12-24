// What Codex tells of the person's usage limits while a turn runs, and a turn that ends at one. The
// recorded locked turn plays back with the messages Codex's app server sends for a limit.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Cause, Effect, Exit, Option } from "effect";
import { TestClock } from "effect/testing";
import { makeCodexClient } from "../../src/codex/client.ts";
import { hearingLimits } from "../../src/codex/limits.ts";
import { lockedAnswer } from "../../src/codex/lockdown.ts";
import { providerAt } from "../../src/codex/provider.ts";
import { lockThread, runTurn, turnStartParams } from "../../src/codex/session.ts";
import { CodexTurnFailed } from "../../src/codex/turn-failure.ts";
import type { LimitWindow } from "../../src/usage-limits.ts";
import { REQUEST, STAND_INS } from "../../scripts/codex/lockdown-run.ts";
import { readSession, replaySession } from "./replay.ts";

const THREAD = {
  ...REQUEST,
  cwd: `${STAND_INS.root}/run`,
  server: {
    url: `http://${STAND_INS.toolHost}/mcp`,
    authorization: STAND_INS.authorization,
    toolTimeoutSec: 60,
  },
  confirmedProvider: Effect.runSync(
    providerAt({ name: null, address: `http://${STAND_INS.modelHost}/v1` }),
  ),
};
const NOW = Date.parse("2026-11-21T09:00:00Z");
const at = (iso: string) => Date.parse(iso) / 1000;
const FIVE_HOURS = { usedPercent: 100, windowDurationMins: 300, resetsAt: at("2026-11-21T12:00Z") };
const WEEK = { usedPercent: 40, windowDurationMins: 10080, resetsAt: at("2026-11-25T08:00Z") };

const told = (rateLimits: Readonly<Record<string, unknown>>) => ({
  from: "codex" as const,
  message: { method: "account/rateLimits/updated", params: { rateLimits } },
});

const failed = (message: string, codexErrorInfo: unknown) => ({ message, codexErrorInfo });

/** The recorded turn, with `said` before it ends as failed with `error`, or as it was recorded. */
function turnWith(said: readonly ReturnType<typeof told>[], error?: unknown) {
  const session = readSession("locked-turn");
  const last = session.findIndex(({ message }) =>
    JSON.stringify(message).includes('"method":"turn/completed"'),
  );
  const end = session[last];
  assert.ok(end !== undefined);
  const ending = `"status":"failed","error":${JSON.stringify(error)}`;
  const words = JSON.stringify(end.message);
  const ended = error ? words.replace('"status":"completed","error":null', ending) : words;
  assert.equal(ended !== words, error !== undefined);
  const message: unknown = JSON.parse(ended);
  return [...session.slice(0, last), ...said, { ...end, message }, ...session.slice(last + 1)];
}

/** What the turn told of the limits, and the limit it ended at. */
async function runOf(session: ReturnType<typeof turnWith>) {
  const heard: (readonly LimitWindow[])[] = [];
  const work = Effect.gen(function* () {
    yield* TestClock.setTime(NOW);
    const replay = yield* replaySession(session);
    const client = yield* makeCodexClient(replay.transport, lockedAnswer);
    const threadId = yield* lockThread(client, THREAD);
    const turn = runTurn(client, turnStartParams(threadId, STAND_INS.task));
    return yield* hearingLimits(client, (windows) => heard.push(windows), turn);
  });
  const exit = await Effect.runPromiseExit(
    Effect.scoped(work).pipe(Effect.provide(TestClock.layer())),
  );
  if (Exit.isSuccess(exit)) return { heard, status: exit.value };
  const error = Option.getOrUndefined(Cause.findErrorOption(exit.cause));
  assert.ok(error instanceof CodexTurnFailed, String(error));
  return { heard, said: error.message, limit: error.limit };
}

const LIMIT = "You've hit your usage limit. Upgrade to Plus to continue.";

void test("a turn hears each limit Codex tells of, and an update keeps the ones it leaves out", async () => {
  const said = [
    told({ limitId: "codex", primary: { ...FIVE_HOURS, usedPercent: 30 }, secondary: WEEK }),
    told({ limitId: "codex_other", primary: { ...FIVE_HOURS, usedPercent: 99 } }),
    told({ primary: { ...FIVE_HOURS, usedPercent: 31 }, secondary: null }),
  ];
  const { heard, status } = await runOf(turnWith(said));
  const week = { minutes: 10080, usedPercent: 40, resetsAt: "2026-11-25T08:00:00.000Z" };
  const fiveHours = { minutes: 300, resetsAt: "2026-11-21T12:00:00.000Z" };
  assert.equal(status, "completed");
  assert.deepEqual(heard, [
    [{ ...fiveHours, usedPercent: 30 }, week],
    [{ ...fiveHours, usedPercent: 31 }, week],
  ]);
});

void test("a turn that ends at the limit says when the last limit reached resets", async () => {
  const said = [told({ primary: FIVE_HOURS, secondary: { ...WEEK, usedPercent: 100 } })];
  const ended = await runOf(turnWith(said, failed(LIMIT, "usageLimitExceeded")));
  assert.equal(ended.said, LIMIT);
  assert.deepEqual(ended.limit, { said: LIMIT, resetsAt: "2026-11-25T08:00:00.000Z" });
});

void test("a limit the person set for the account counts as one too", async () => {
  const own = { limit: "20", used: "20", remainingPercent: 0, resetsAt: at("2026-12-01T00:00Z") };
  const ended = await runOf(
    turnWith(
      [told({ primary: { ...FIVE_HOURS, usedPercent: 3 }, individualLimit: own })],
      failed(LIMIT, "usageLimitExceeded"),
    ),
  );
  assert.deepEqual(ended.limit, { said: LIMIT, resetsAt: "2026-12-01T00:00:00.000Z" });
});

void test("with no limit told of, the time in Codex's words is the reset, and else none is known", async () => {
  const words = "You've hit your usage limit. Try again at Nov 25th, 2026 8:00 AM.";
  const timed = await runOf(turnWith([], failed(words, "usageLimitExceeded")));
  assert.deepEqual(timed.limit, {
    said: words,
    resetsAt: new Date(2026, 10, 25, 8, 1).toISOString(),
  });
  const untimed = await runOf(turnWith([], failed(LIMIT, "rateLimitExceeded")));
  assert.deepEqual(untimed.limit, { said: LIMIT });
});

const attempts = (httpStatusCode: number) => ({
  responseTooManyFailedAttempts: { httpStatusCode },
});

void test("too many failed attempts is a limit when the server said so, and no other failure is", async () => {
  const busy = await runOf(turnWith([], failed("exceeded retry limit", attempts(429))));
  assert.deepEqual(busy.limit, { said: "exceeded retry limit" });
  const full = [told({ primary: FIVE_HOURS })];
  for (const info of [attempts(500), "serverOverloaded", null]) {
    const ended = await runOf(turnWith(full, failed(LIMIT, info)));
    assert.deepEqual([ended.said, ended.limit], [LIMIT, undefined]);
  }
});
