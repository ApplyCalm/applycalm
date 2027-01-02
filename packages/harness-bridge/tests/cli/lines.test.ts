// Short commands of a tool, on small programs of the system's own shell.
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { Socket } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Writable } from "node:stream";
import { test, type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import { Effect, Result } from "effect";
import { type CliCommand, type Heard, readTool, runLines } from "../../src/cli/lines.ts";
import { TurnPrograms } from "../../src/turn-programs.ts";
import { holdOpen, holdPipes } from "../hold.ts";

// More than a pipe holds, so the tool is sure to leave some of it unread.
const input = `${"a".repeat(4_000_000)}\n`;

const scripts = {
  reply: "exec <hold; echo ready >&2; read -r word && echo one && echo two",
  inherited: "exec 3<hold 0<&-; read -r word <&3 & echo one",
  blocked: "exec <hold; echo one; echo ready >&2; read -r word",
};

async function read(t: TestContext, scenario: keyof typeof scripts) {
  const cwd = mkdtempSync(join(tmpdir(), "cli-lines-"));
  t.after(() => rmSync(cwd, { recursive: true }));
  const hold = holdOpen(cwd);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const ready = Promise.withResolvers<ChildProcess>();
  let closed: Promise<unknown> | undefined;
  const started = (child: ChildProcess) => {
    assert.ok(child.stdin && child.stderr && child.stdout);
    closed = once(child.stdout, "close");
    const failed = once(child.stdin, "error");
    const waiting = scenario === "inherited" ? once(child, "exit") : once(child.stderr, "data");
    void Promise.all([failed, waiting]).then(() => ready.resolve(child), ready.reject);
  };
  const command = { program: "/bin/sh", args: ["-c", scripts[scenario]], cwd, env: {}, input };
  const task = readTool("grok", command).pipe(Effect.provideService(TurnPrograms, { started }));
  const reading = Effect.runPromise(Effect.result(task), { signal: t.signal });
  try {
    const child = await Promise.race([
      ready.promise,
      reading.then(() => undefined),
      once(t.signal, "abort").then(() => undefined),
    ]);
    assert.ok(child, "tool finished before the failed write");
    t.mock.timers.tick(1999);
    assert.equal(child.stdout?.destroyed, false);
    if (scenario === "reply") hold.reply();
    else {
      t.mock.timers.tick(1);
      assert.equal(child.stdout?.destroyed, true);
    }
  } finally {
    hold.close();
    t.mock.timers.reset();
    await reading;
    // A late close can clear a timer with the same ID on the next test's clock.
    await closed;
  }
  return reading;
}

void test("an answer counts when the tool leaves its input unread", async (t) => {
  const answer = await read(t, "reply");
  assert.deepEqual(answer, Result.succeed(["one", "two"]));
});

void test("a program the tool left behind does not keep the turn waiting", async (t) => {
  const answer = await read(t, "inherited");
  assert.ok(Result.isFailure(answer));
  assert.equal(answer.failure.step, "transport");
});

void test("a tool that goes on without its input is given up", async (t) => {
  const answer = await read(t, "blocked");
  assert.ok(Result.isFailure(answer));
  assert.equal(answer.failure.step, "transport");
});

/** What a turn hears of each line of leaves.ts. */
const HEARD: Readonly<Record<string, readonly Heard[]>> = {
  started: [{ kind: "started" }],
  said: [{ kind: "said", words: "Filled" }],
  ended: [{ kind: "ended" }],
};
const SERVER = { url: "http://127.0.0.1:1/mcp", authorization: "", toolTimeoutSec: 60 };
const LEAVES = join(import.meta.dirname, "leaves.ts");

/**
 * Runs a turn of `program`, or of leaves.ts with `words`, on a clock that stands until a test moves
 * it. Gives how the turn ends, its tool's pipes, and when the tool has exited.
 */
async function turnOf(
  t: TestContext,
  words: readonly string[],
  { said = async () => undefined, heard, program = process.execPath, more }: TurnOf = {},
) {
  const [over, closed] = [new AbortController(), Promise.withResolvers<unknown>()];
  // As above, a pipe that closes late could clear a timer on the next test's clock.
  t.after(() => {
    over.abort();
    return closed.promise;
  });
  const hold = await holdPipes();
  t.after(() => hold.close());
  const cwd = mkdtempSync(join(tmpdir(), "cli-lines-"));
  t.after(() => rmSync(cwd, { recursive: true, maxRetries: 3 }));
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const [tool, exited] = [Promise.withResolvers<Tool>(), Promise.withResolvers<unknown>()];
  const started = (child: ChildProcess) => {
    const { stdin, stdout } = child;
    assert.ok(stdin && stdout instanceof Socket);
    tool.resolve({ stdin, stdout });
    stdout.once("close", closed.resolve);
    void once(child, "exit").then(exited.resolve, () => {});
  };
  const env = { ELECTRON_RUN_AS_NODE: "1", TEST_PIPE_PORT: hold.port };
  const command = { program, args: [LEAVES, ...words], cwd, env, ...more };
  const turn = { cwd, prompt: "", compactPrompt: "", task: "Fill it", said, server: SERVER };
  const task = runLines("grok", command, turn, (line) => {
    heard?.(line);
    return HEARD[line] ?? [];
  });
  const run = Effect.result(task).pipe(Effect.provideService(TurnPrograms, { started }));
  const signal = AbortSignal.any([t.signal, over.signal]);
  const end = Effect.runPromise(run, { signal }).then((result) =>
    Result.isFailure(result) ? result.failure.step : result.success,
  );
  return { end, tool: tool.promise, exited: exited.promise };
}

interface Tool {
  readonly stdin: Writable;
  readonly stdout: Socket;
}

interface TurnOf {
  readonly said?: () => Promise<void>;
  /** Hears each line the turn reads. */
  readonly heard?: (line: string) => void;
  readonly program?: string;
  /** What else the tool gets. */
  readonly more?: Pick<CliCommand, "input">;
}

// The timeout ends each of these where a turn waits for the program its tool left.
const LEFT = { timeout: 20_000 };

void test(
  "a turn ends two seconds after its tool exited, though a program it left holds its output",
  LEFT,
  async (t) => {
    const said = Promise.withResolvers<void>();
    const { end, exited } = await turnOf(t, ["no result", "holds"], {
      said: async () => said.resolve(),
    });
    await Promise.all([said.promise, exited]);
    let over = false;
    void end.then(() => (over = true));
    t.mock.timers.tick(1999);
    await setImmediate();
    assert.equal(over, false);
    t.mock.timers.tick(1);
    assert.equal(await end, "closed");
  },
);

void test(
  "a program the tool left that writes without a pause does not keep the turn either",
  LEFT,
  async (t) => {
    const wrote = Promise.withResolvers<void>();
    const { end, exited } = await turnOf(t, ["no result", "writes"], {
      heard: (line) => {
        if (line === "y") wrote.resolve();
      },
    });
    await Promise.all([exited, wrote.promise]);
    t.mock.timers.tick(2000);
    assert.equal(await end, "closed");
  },
);

for (const [how, more] of [
  ["", {}],
  [" and left its input unread", { input }],
] as const)
  void test(
    `what a tool wrote before it exited${how} is read whole, however long the app takes`,
    LEFT,
    async (t) => {
      const [said, kept] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
      const { end, exited } = await turnOf(t, ["late result", "holds"], {
        more,
        said: () => {
          said.resolve();
          return kept.promise;
        },
      });
      // The tool exits though the app is still busy with its first words.
      await Promise.all([said.promise, exited]);
      t.mock.timers.tick(2000);
      await setImmediate();
      kept.resolve();
      assert.equal(await end, "completed");
    },
  );

const MB = 1024 * 1024;
for (const [who, words, how] of [
  ["a tool", ["long result", "holds"], "completed"],
  ["a program its tool left", ["no result", "writes"], "closed"],
] as const)
  void test(
    `${who} that writes more than a busy app reads waits for it, and fills no memory`,
    LEFT,
    async (t) => {
      const [said, kept] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
      const { end, tool, exited } = await turnOf(t, words, {
        said: () => {
          said.resolve();
          return kept.promise;
        },
      });
      const { stdout } = await tool;
      await said.promise;
      while (!stdout.isPaused() && stdout.bytesRead < 15 * MB) await setImmediate();
      assert.ok(stdout.bytesRead < 9 * MB, `${String(stdout.bytesRead)} bytes were read`);
      kept.resolve();
      await exited;
      t.mock.timers.tick(2000);
      assert.equal(await end, how);
    },
  );

void test(
  "a turn whose tool works on past a failed write says that the pipe broke",
  LEFT,
  async (t) => {
    const said = Promise.withResolvers<void>();
    const { end, tool } = await turnOf(t, ["works"], {
      more: { input },
      said: async () => said.resolve(),
    });
    await said.promise;
    const { stdin } = await tool;
    const failed = once(stdin, "error");
    stdin.destroy(new Error("The pipe broke"));
    await failed;
    t.mock.timers.tick(2000);
    assert.equal(await end, "transport");
  },
);

void test(
  "a turn whose tool's output can't be read says that, and not that the tool closed",
  LEFT,
  async (t) => {
    const { end, tool, exited } = await turnOf(t, ["no result", "holds"]);
    await exited;
    (await tool).stdout.destroy(new Error("The pipe broke"));
    assert.equal(await end, "transport");
  },
);

void test("a turn whose tool still runs as it ends leaves no wait behind", LEFT, async (t) => {
  const { end, exited } = await turnOf(t, ["stays"]);
  const waits = t.mock.method(globalThis, "setTimeout");
  const ended = t.mock.method(globalThis, "clearTimeout");
  assert.equal(await end, "completed");
  await exited;
  await setImmediate();
  const cleared = ended.mock.calls.map((call) => call.arguments[0]);
  const left = waits.mock.calls.filter((call) => !cleared.includes(call.result));
  assert.equal(left.length, 0);
});

void test("a turn whose program does not start says so", LEFT, async (t) => {
  const { end } = await turnOf(t, [], { program: join(tmpdir(), "no-such-tool") });
  assert.equal(await end, "launch");
});

void test("a turn refused before its tools are known counts nothing", async () => {
  const used: Heard = {
    kind: "usage",
    used: [{ model: "sample", tokens: { input: 1, output: 1 } }],
  };
  const heard: Record<string, Heard> = {
    used,
    started: { kind: "started" },
    ended: { kind: "ended" },
  };
  const readWords = (line: string) => line.split(" ").flatMap((word) => heard[word] ?? []);
  const run = async (lines: string) => {
    const told: string[] = [];
    const command = { program: "/bin/sh", args: ["-c", `echo ${lines}`], cwd: tmpdir(), env: {} };
    const turn = {
      cwd: tmpdir(),
      prompt: "",
      compactPrompt: "",
      task: "Find this job.",
      found: async () => undefined,
      started: () => void told.push("started"),
      usage: () => void told.push("used"),
    };
    const end = await Effect.runPromise(Effect.result(runLines("grok", command, turn, readWords)));
    return [Result.isFailure(end) ? end.failure.step : end.success, told];
  };
  assert.deepEqual(await run("used ended"), ["lockdown", []]);
  assert.deepEqual(await run("started used ended"), ["completed", ["started", "used"]]);
});
