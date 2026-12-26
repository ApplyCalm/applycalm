// Short commands of a tool, on small programs of the system's own shell.
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { Effect, Result } from "effect";
import { type Heard, readTool, runLines } from "../../src/cli/lines.ts";
import { TurnPrograms } from "../../src/turn-programs.ts";
import { holdOpen } from "../hold.ts";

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
