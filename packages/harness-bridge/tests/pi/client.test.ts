import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { Effect, Fiber, Result } from "effect";
import type { ModelUse } from "../../src/token-usage.ts";
import type { PiAnswers } from "../../src/pi/asks.ts";
import { runPi } from "../../src/pi/client.ts";
import { TurnPrograms } from "../../src/turn-programs.ts";
import { holdPipes } from "../hold.ts";

/**
 * Pi on `scenario`: how to start it and the turn it gets, which keeps in `starts` what Pi had
 * received each time the turn started, and is `heard` once Pi says its first words.
 */
async function pi(scenario: string, starts?: string[]) {
  const cwd = await mkdtemp(join(tmpdir(), "pi-rpc-"));
  const command = {
    program: process.execPath,
    args: [join(import.meta.dirname, "replay.ts"), scenario],
    env: { ELECTRON_RUN_AS_NODE: "1" },
    cwd,
    ready: join(cwd, "ready"),
  };
  const words: string[] = [];
  const used: (readonly ModelUse[])[] = [];
  const heard = Promise.withResolvers<void>();
  const turn = {
    cwd,
    pictures: scenario === "pictures" ? [{ kind: "png" as const, bytes: new Uint8Array([1]) }] : [],
    task: "/mcp",
    prompt: "Sample",
    compactPrompt: "",
    server: {
      url: "http://127.0.0.1:1234/mcp",
      authorization: "Bearer synthetic",
      toolTimeoutSec: 60,
    },
    said: async (text: string) => {
      if (scenario === "storage") throw new Error("Sample workspace write failed");
      words.push(text);
      heard.resolve();
    },
    usage: (told: readonly ModelUse[]) => used.push(told),
    started: () => starts?.push(readFileSync(join(cwd, "calls"), "utf8")),
  };
  const selected = { provider: "sample", id: scenario === "mismatch" ? "other" : "scripted" };
  return { cwd, command, turn, selected, words, used, heard: heard.promise };
}

/**
 * Runs `turn` to its end. At `limit` it stops the turn, which ends its Pi, and then fails. A Pi left
 * at work would keep this file from ending, however its tests went.
 */
async function ended<A, E>(turn: Effect.Effect<A, E>, limit = AbortSignal.timeout(6000)) {
  try {
    return await Effect.runPromise(turn, { signal: limit });
  } catch (error) {
    if (limit.aborted) throw new Error("Pi did not exit", { cause: error });
    throw error;
  }
}

/** Runs Pi on `scenario`, and keeps in `starts` what Pi had received each time the turn started. */
async function run(scenario: string, effort?: string, starts?: string[]) {
  const { cwd, command, turn, selected, words } = await pi(scenario, starts);
  let hold: Awaited<ReturnType<typeof holdPipes>> | undefined;
  try {
    if (scenario === "pipe" || scenario === "crash") {
      hold = await holdPipes();
      Object.assign(command.env, { TEST_PIPE_PORT: hold.port });
    }
    const result = await ended(Effect.result(runPi(command, turn, selected, effort)));
    const calls = await readFile(join(cwd, "calls"), "utf8");
    const failure = Result.isFailure(result) ? result.failure : undefined;
    const end = Result.isFailure(result) ? result.failure.step : result.success;
    return { end, calls, words, ...(failure?.limit ? { limit: failure.limit } : {}) };
  } finally {
    hold?.close();
    await rm(cwd, { recursive: true, force: true });
  }
}

async function withPipesHeld(scenario: "pipe" | "crash") {
  const starts: string[] = [];
  const { calls, end } = await run(scenario, undefined, starts);
  assert.equal(starts.length, 1, "Pi never took the task");
  assert.match(calls, /pipes held\n$/, scenario);
  return end;
}

async function testStoppedBeforeStart() {
  const starts: string[] = [];
  const { cwd, command, turn, selected, words, heard } = await pi("late", starts);
  try {
    const signal = AbortSignal.timeout(6000);
    const running = Effect.runFork(runPi(command, turn, selected), { signal });
    await Promise.race([heard, Effect.runPromise(Fiber.await(running))]);
    await Effect.runPromise(Fiber.interrupt(running));
    assert.deepEqual(words, ["Early"], "Pi never replied");
    const calls = readFileSync(join(cwd, "calls"), "utf8");
    assert.equal(
      calls,
      "get_state\nprompt\nclear_queue\nabort\n",
      "Pi took the task as it stopped",
    );
    assert.deepEqual(starts, []);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

async function testGivingUp() {
  const { cwd, command, turn, selected, words, heard } = await pi("late");
  const programs: ChildProcess[] = [];
  const told = { started: (child: ChildProcess) => void programs.push(child) };
  const early = new AbortController();
  try {
    void heard.then(() => early.abort());
    await assert.rejects(
      ended(
        runPi(command, turn, selected).pipe(Effect.provideService(TurnPrograms, told)),
        AbortSignal.any([early.signal, AbortSignal.timeout(6000)]),
      ),
      /Pi did not exit/,
    );
    assert.deepEqual(words, ["Early"], "Pi never replied");
    const left = programs.filter((child) => child.exitCode === null && child.signalCode === null);
    assert.deepEqual([programs.length, left.length], [1, 0], "Pi still runs");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

async function testWrongModelOrExtension() {
  for (const [scenario, end] of [
    ["mismatch", "selection"],
    ["missing", "extension"],
  ] as const) {
    const starts: string[] = [];
    const result = await run(scenario, undefined, starts);
    assert.deepEqual(result, { end, calls: "get_state\n", words: [] });
    assert.deepEqual(starts, [], scenario);
  }
}

async function testLimit() {
  const said = "429 You exceeded your current quota.";
  assert.deepEqual((await run("limit")).limit, { said });
  const { end, limit, words } = await run("failure");
  assert.deepEqual([end, limit], ["incomplete", undefined]);
  assert.deepEqual(words, ["First\u2028line\u2029second"]);
}

async function testNormalSettlement() {
  const starts: string[] = [];
  assert.deepEqual(await run("normal", undefined, starts), {
    end: "completed",
    calls: "get_state\nprompt\nextension_ui_response\n",
    words: ["First\u2028line\u2029second", "Finished"],
  });
  assert.deepEqual(starts, ["get_state\nprompt\n"]);
}

async function testUsage() {
  const { cwd, command, turn, selected, used } = await pi("counted");
  try {
    assert.equal(await ended(runPi(command, turn, selected)), "completed");
    const tokens = { input: 2, cacheRead: 6, cacheWrite: 8, output: 4 };
    assert.deepEqual(used.at(-1), [{ model: "scripted", ownKey: true, tokens, costUsd: 0.5 }]);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

async function testSupportedEffort() {
  assert.deepEqual(await run("normal", "high"), {
    end: "completed",
    calls: "get_state\nset_thinking_level\nget_state\nprompt\nextension_ui_response\n",
    words: ["First\u2028line\u2029second", "Finished"],
  });
}

async function testUnsupportedOrClampedEffort(scenario: string, effort: string, calls: string) {
  assert.deepEqual(await run(scenario, effort), { end: "effort", calls, words: [] });
}

/** A turn with the person's own setup, whose dialogs `answers` takes, and what Pi had received. */
async function own(
  answer: PiAnswers["answer"],
  effort = "high",
  isOver: PiAnswers["ended"] = () => {},
) {
  const { cwd, command, turn, selected, words } = await pi("own");
  return {
    words,
    turn: runPi({ ...command, answers: { answer, ended: isOver } }, turn, selected, effort),
    calls: () => readFile(join(cwd, "calls"), "utf8"),
    remove: () => rm(cwd, { recursive: true, force: true }),
  };
}

async function testOwnSetup() {
  const [lines, over]: [string[], string[]] = [[], []];
  const { turn, words, calls, remove } = await own(
    async (line) => {
      lines.push(line);
      return { value: "yes" };
    },
    "high",
    (call) => over.push(call),
  );
  try {
    assert.equal(await ended(turn), "completed");
    assert.deepEqual(words, ["First\u2028line\u2029second", "Finished"]);
    // The dialog before the task is not the person's to answer, and the level is not set again.
    assert.deepEqual(lines, [
      '{"type":"extension_ui_request","id":"permission","method":"confirm"}',
    ]);
    assert.deepEqual(over, ["one/1"]);
    const heard = (await calls()).trim().split("\n");
    assert.deepEqual(heard.toSorted(), [
      "extension_ui_response",
      "extension_ui_response",
      "get_state",
      "prompt",
    ]);
  } finally {
    await remove();
  }
}

async function testOwnSetupLevel() {
  const { turn, calls, remove } = await own(async () => ({ value: "yes" }), "low");
  try {
    const result = await ended(Effect.result(turn));
    assert.equal(Result.isFailure(result) && result.failure.step, "effort");
    assert.doesNotMatch(await calls(), /set_thinking_level|prompt/u);
  } finally {
    await remove();
  }
}

async function testStoppedCard() {
  const shown = Promise.withResolvers<AbortSignal>();
  const { turn, remove } = await own((_line, gone) => {
    shown.resolve(gone);
    return new Promise((done) =>
      gone.addEventListener("abort", () => done({ cancelled: true }), { once: true }),
    );
  });
  try {
    const running = Effect.runFork(turn, { signal: AbortSignal.timeout(6000) });
    const gone = await shown.promise;
    assert.equal(gone.aborted, false);
    await Effect.runPromise(Fiber.interrupt(running));
    assert.equal(gone.aborted, true);
  } finally {
    await remove();
  }
}

async function testFailedCard() {
  const { turn, remove } = await own(() => Promise.reject(new Error("Sample card failed")));
  try {
    const result = await ended(Effect.result(turn));
    assert.equal(Result.isFailure(result) && result.failure.step, "reply");
  } finally {
    await remove();
  }
}

// Every case starts a real process. Launching the whole suite at once can exhaust a turn's six seconds.
void describe("Pi RPC client", { concurrency: 3 }, () => {
  void test(
    "Pi gets no prompt when the model or prompt extension is wrong",
    testWrongModelOrExtension,
  );
  void test(
    "Pi starts once on the text prompt, refuses approvals and waits for settlement",
    testNormalSettlement,
  );
  void test(
    "a turn stopped before Pi took the task never says it started, though Pi takes it then",
    testStoppedBeforeStart,
  );
  void test("a text-only Pi model receives no pictures or prompt", async () => {
    assert.deepEqual(await run("pictures"), { end: "pictures", calls: "get_state\n", words: [] });
  });
  void test("Pi keeps an answer received before the prompt acknowledgment", async () => {
    assert.deepEqual((await run("early")).words, [
      "Early",
      "First\u2028line\u2029second",
      "Finished",
    ]);
  });
  void test("an inherited stderr pipe cannot keep a finished Pi run alive", async () => {
    assert.equal(await withPipesHeld("pipe"), "completed");
  });
  void test("a crash before settlement fails the turn even when a descendant holds stdout", async () => {
    // Node may report the lost pipe as an end or as an error.
    assert.ok(["closed", "reply"].includes(await withPipesHeld("crash")));
  });
  void test("a rejected prompt closes stdin without starting or waiting for settlement", async () => {
    const starts: string[] = [];
    assert.deepEqual(await run("refused", undefined, starts), {
      end: "prompt",
      calls: "get_state\nprompt\n",
      words: [],
    });
    assert.deepEqual(starts, []);
  });
  void test("an error saving Pi's words reaches the workspace", () =>
    assert.rejects(run("storage"), /Sample workspace write failed/));
  void test("Pi omits partial text from an aborted message", async () => {
    assert.deepEqual((await run("aborted")).words, ["First\u2028line\u2029second"]);
  });
  void test(
    "a failed turn omits partial text, stays incomplete and names a limit only if reached",
    testLimit,
  );
  void test("a locked Pi that would shorten its conversation gets no prompt", async () => {
    assert.deepEqual(await run("compacts"), { end: "state", calls: "get_state\n", words: [] });
  });
  void test("Pi sets a supported thinking level before sending the task", testSupportedEffort);
  void test("Pi refuses an unsupported thinking level before sending the task", () =>
    testUnsupportedOrClampedEffort("normal", "xhigh", "get_state\n"));
  void test("Pi must confirm the effort before the prompt goes out", () =>
    testUnsupportedOrClampedEffort(
      "clamped",
      "high",
      "get_state\nset_thinking_level\nget_state\n",
    ));
});

void describe("Pi with the person's own setup", { concurrency: true }, () => {
  void test("its dialogs reach them once the task is out", testOwnSetup);
  void test(
    "it has to start with the chosen level, which ApplyCalm sets no more",
    testOwnSetupLevel,
  );
  void test("a stop takes back the card that waits", testStoppedCard);
  void test("a dialog ApplyCalm fails to answer ends the turn", testFailedCard);
});

void test("a turn hears the tokens and the cost of Pi's messages, added up", testUsage);

void describe("Tests of Pi that cannot go on", { concurrency: true }, () => {
  void test(
    "a turn cancelled at Pi's first words fails, and ends the Pi it started first",
    testGivingUp,
  );
  void test("the scripted Pi fails when the program that holds its pipes never starts", async () => {
    assert.equal((await run("unheld")).end, "closed");
  });
});
