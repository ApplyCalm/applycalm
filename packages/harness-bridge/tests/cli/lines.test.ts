// Short commands of a tool, on small programs of the system's own shell.
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { Effect, Result } from "effect";
import { readTool } from "../../src/cli/lines.ts";

// More than a pipe holds, so the tool is sure to leave some of it unread.
const input = `${"a".repeat(4_000_000)}\n`;

const read = (script: string) =>
  Effect.runPromise(
    Effect.result(
      readTool("grok", { program: "/bin/sh", args: ["-c", script], cwd: tmpdir(), env: {}, input }),
    ),
  );

void test("an answer counts when the tool leaves its input unread", async () => {
  // The input closes well before the answer, so the error of the write is known when it comes.
  const answer = await read("exec 0<&-; sleep 0.2; echo one; echo two");
  assert.deepEqual(answer, Result.succeed(["one", "two"]));
});

void test("a program the tool left behind does not keep the turn waiting", async () => {
  const answer = await read("exec 0<&-; sleep 25 & echo one");
  assert.ok(Result.isFailure(answer));
  assert.equal(answer.failure.step, "transport");
});

void test("a tool that goes on without its input is given up", async () => {
  const answer = await read("exec 0<&-; echo one; exec sleep 60");
  assert.ok(Result.isFailure(answer));
  assert.equal(answer.failure.step, "transport");
});
