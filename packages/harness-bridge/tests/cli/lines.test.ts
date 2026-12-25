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
  assert.deepEqual(await read("echo one; echo two"), Result.succeed(["one", "two"]));
});

void test("a tool that goes on without its input is given up", async () => {
  const answer = await read("exec 0<&-; echo one; exec sleep 60");
  assert.ok(Result.isFailure(answer));
  assert.equal(answer.failure.step, "transport");
});
