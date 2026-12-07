import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { Cause, Effect, Exit, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { CodexGone, makeCodexClient } from "../../src/codex/client.ts";
import { lockedAnswer, ProviderNotConfirmed } from "../../src/codex/lockdown.ts";
import {
  CatalogUnread,
  lockThread,
  runTurn,
  startLockedCodex,
  type ThreadRequest,
  turnStartParams,
} from "../../src/codex/session.ts";
import { REQUEST, STAND_INS } from "../../scripts/codex/lockdown-run.ts";
import { onSession, readSession, replaySession } from "./replay.ts";

// The turn and thread of the recording.
const TURN = "01a23500-a6fc-7701-a5fd-cc605bace09f";
const THREAD_ID = "01a23500-a6e8-72e0-883b-6d8e8461ea5d";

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
        Effect.flatMap((threadId) => runTurn(client, turnStartParams(threadId, STAND_INS.task))),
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

/** The recording, cut off just after Codex answers `turn/start`, as when Codex exits mid-turn. */
function cutAfterTurnStart() {
  const session = readSession("locked-turn");
  const asked = session.findIndex(
    ({ from, message }) =>
      from === "applycalm" && JSON.stringify(message).includes('"method":"turn/start"'),
  );
  const { message } = session[asked] ?? {};
  const id = typeof message === "object" && message !== null && "id" in message ? message.id : -1;
  const answered = session.findIndex(
    (line, at) =>
      at > asked &&
      line.from === "codex" &&
      typeof line.message === "object" &&
      line.message !== null &&
      "id" in line.message &&
      line.message.id === id,
  );
  assert.ok(answered > asked, "the recording answers turn/start");
  return session.slice(0, answered + 1);
}

void test("a turn fails, and does not wait for ever, when Codex stops before it ends", async () => {
  const stopped = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession(cutAfterTurnStart());
        const client = yield* makeCodexClient(replay.transport, lockedAnswer);
        const threadId = yield* lockThread(client, THREAD);
        return yield* Effect.flip(runTurn(client, turnStartParams(threadId, STAND_INS.task)));
      }),
    ),
  );
  assert.ok(stopped instanceof CodexGone, String(stopped));
});

/**
 * An agent's message as Codex 0.173.0 sends it once the item completes, in the shape the lockdown
 * spike's wire log holds (spikes/codex-lockdown/runs/cancel/logs/app-server-wire.jsonl).
 */
const message = (id: string, text: string, phase: string | null, turnId = TURN) => ({
  from: "codex" as const,
  message: {
    method: "item/completed",
    params: {
      item: {
        type: "agentMessage",
        moderation: null,
        id,
        text,
        phase,
        memoryCitation: null,
        delivery: null,
        questions: null,
        startedAtMs: 1796185570000,
        completedAtMs: 1796185570000,
      },
      threadId: THREAD_ID,
      turnId,
      contentTokenCount: null,
      completedAtMs: 1796185570000,
    },
  },
});

/** The recording, with Codex's `messages` just before the turn ends. */
function withMessages(messages: readonly ReturnType<typeof message>[]) {
  const session = readSession("locked-turn");
  const ended = session.findIndex(({ message: sent }) =>
    JSON.stringify(sent).includes('"method":"turn/completed"'),
  );
  assert.ok(ended > 0, "the recording ends the turn");
  return [...session.slice(0, ended), ...messages, ...session.slice(ended)];
}

void test("the person gets the agent's answers in the turn, and not its commentary while it works", async () => {
  const said: string[] = [];
  const keep = (words: string) => {
    said.push(words);
    return Promise.resolve();
  };
  const status = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession(
          withMessages([
            message("msg_1", "I am reading the page.", "commentary"),
            message("msg_2", "The posting asks for five years of support work.", "final_answer"),
            message("msg_3", "  ", null),
            message("msg_4", "This belongs to another turn.", null, "another-turn"),
            message("msg_5", "Your profile holds no phone number.", null),
          ]),
        );
        const client = yield* makeCodexClient(replay.transport, lockedAnswer);
        const threadId = yield* lockThread(client, THREAD);
        const ended = yield* runTurn(client, turnStartParams(threadId, STAND_INS.task), keep);
        yield* replay.finished;
        return ended;
      }),
    ),
  );
  assert.equal(status, "completed");
  assert.deepEqual(said, [
    "The posting asks for five years of support work.",
    "Your profile holds no phone number.",
  ]);
});

void test("turn/start carries the person's text alone when they chose no effort or speed", () => {
  assert.deepEqual(turnStartParams("thread-1", "Fill the form."), {
    threadId: "thread-1",
    input: [{ type: "text", text: "Fill the form." }],
  });
});

void test("turn/start carries the effort and speed the person chose", () => {
  const choice = { effort: "max", serviceTier: "priority" };
  assert.deepEqual(turnStartParams("thread-1", "Fill the form.", choice), {
    threadId: "thread-1",
    input: [{ type: "text", text: "Fill the form." }],
    effort: "max",
    serviceTier: "priority",
  });
});

/**
 * Starts a locked Codex whose catalog prints `catalog`, and notes whether it printed it and whether
 * its app server ran. The made-up program finds its files beside itself, so no path enters the shell.
 */
async function startWithCatalog(catalog: string) {
  const bin = mkdtempSync(join(tmpdir(), "applycalm-catalog-"));
  try {
    writeFileSync(join(bin, "catalog.txt"), catalog);
    const program = join(bin, "codex");
    writeFileSync(
      program,
      [
        "#!/bin/sh",
        'here=$(dirname "$0")',
        'if [ "$1" = "debug" ]; then cat "$here/catalog.txt" && touch "$here/printed"; exit 0; fi',
        'touch "$here/served"',
        "",
      ].join("\n"),
    );
    chmodSync(program, 0o755);
    const locked = { ...THREAD, cwd: bin, program, env: { PATH: "/usr/bin:/bin" } };
    const ended = await Effect.runPromise(Effect.result(Effect.scoped(startLockedCodex(locked))));
    return {
      ended,
      printed: existsSync(join(bin, "printed")),
      served: existsSync(join(bin, "served")),
    };
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

void test("a catalog Codex prints that ApplyCalm cannot read fails as unread, and no app server starts", async () => {
  for (const catalog of ["not a catalog", '{"models": 7}']) {
    const { ended, printed, served } = await startWithCatalog(catalog);
    assert.equal(printed, true);
    assert.ok(Result.isFailure(ended) && ended.failure instanceof CatalogUnread, String(ended));
    assert.equal(served, false);
  }
});

/** Resolves once `done` answers true, checking again each time the event loop is free. */
async function until(done: () => boolean): Promise<void> {
  while (!done()) await setImmediate();
}

function isGone(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") return true;
    throw error;
  }
}

/**
 * Starts a locked run on a made-up Codex whose catalog command hangs, and once that command runs,
 * moves the clock past the time limit or stops the run. The command marks a SIGTERM before it
 * ends, so one that ended by itself cannot pass. Answers how the start ended, once it is gone.
 * It waits in short sleeps: macOS's sh, bash 3.2, can hold a trap until a long `wait` ends.
 */
async function hangOnCatalog(then: "time limit" | "stop") {
  const bin = mkdtempSync(join(tmpdir(), "applycalm-catalog-"));
  try {
    const program = join(bin, "codex");
    writeFileSync(
      program,
      [
        "#!/bin/sh",
        'here=$(dirname "$0")',
        'if [ "$1" = "debug" ]; then',
        "  trap 'touch \"$here/stopped\"; exit 143' TERM",
        '  echo $$ > "$here/pid.part" && mv "$here/pid.part" "$here/pid"',
        "  i=0",
        '  while [ "$i" -lt 300 ]; do /bin/sleep 0.1; i=$((i + 1)); done',
        "  exit 0",
        "fi",
        'touch "$here/served"',
        "",
      ].join("\n"),
    );
    chmodSync(program, 0o755);
    const locked = { ...THREAD, cwd: bin, program, env: { PATH: "/usr/bin:/bin" } };
    const pidFile = join(bin, "pid");
    const ended = await Effect.runPromise(
      Effect.gen(function* () {
        const starting = yield* Effect.forkChild(
          Effect.result(Effect.scoped(startLockedCodex(locked))),
        );
        yield* Effect.promise(() =>
          until(() => existsSync(pidFile) || starting.pollUnsafe() !== undefined),
        );
        yield* then === "time limit" ? TestClock.adjust("15 seconds") : Fiber.interrupt(starting);
        return yield* Fiber.await(starting);
      }).pipe(Effect.provide(TestClock.layer())),
    );
    await until(() => isGone(Number(readFileSync(pidFile, "utf8").trim())));
    return {
      ended,
      stopped: existsSync(join(bin, "stopped")),
      served: existsSync(join(bin, "served")),
    };
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

// A Codex that hangs on its catalog must fail the run with a reason, never hold it open.
void test("a catalog Codex does not print in 15 s fails as unread, its command stops, and no app server starts", async () => {
  const { ended, stopped, served } = await hangOnCatalog("time limit");
  const failure =
    Exit.isSuccess(ended) && Result.isFailure(ended.value) ? ended.value.failure : undefined;
  assert.ok(failure instanceof CatalogUnread, String(ended));
  // The time limit ended it: a command that ended by itself would fail with its own exit.
  assert.match(failure.message, /^No catalog in 15000 ms$/);
  assert.equal(stopped, true);
  assert.equal(served, false);
});

void test("a run stopped while Codex prints its catalog stops the catalog command, and no app server starts", async () => {
  const { ended, stopped, served } = await hangOnCatalog("stop");
  assert.ok(Exit.isFailure(ended) && Cause.hasInterruptsOnly(ended.cause), String(ended));
  assert.equal(stopped, true);
  assert.equal(served, false);
});
