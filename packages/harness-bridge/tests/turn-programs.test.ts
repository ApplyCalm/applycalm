// Each harness tells the turn of the programs it starts, and starts them in a group of their own,
// so a force stop can end them and all they started (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { runAcp } from "../src/acp/client.ts";
import { type CliCommand, runLines } from "../src/cli/lines.ts";
import { startCodex } from "../src/codex/process.ts";
import { runPi } from "../src/pi/client.ts";
import { TurnPrograms } from "../src/turn-programs.ts";

const turn = {
  prompt: "Only fill the form.",
  compactPrompt: "Keep the answers.",
  task: "Fill it",
  cwd: "",
  server: { url: "http://127.0.0.1:1/mcp", authorization: "Bearer sample", toolTimeoutSec: 60 },
};

/** A program that ends at once, which no harness takes for its own agent. */
function ending(folder: string): CliCommand {
  const program = join(folder, "agent");
  writeFileSync(program, "#!/bin/sh\n", { mode: 0o755 });
  return { program, args: [], cwd: folder, env: { PATH: "/usr/bin:/bin" } };
}

const HARNESSES: Readonly<
  Record<string, (command: CliCommand) => Effect.Effect<unknown, unknown>>
> = {
  Codex: (command) => Effect.scoped(startCodex(command)),
  "a command line tool": (command) => runLines("claude", command, turn, () => []),
  "an ACP agent": (command) => runAcp(command, turn, "sample"),
  Pi: (command) =>
    runPi({ ...command, ready: join(command.cwd, "ready") }, turn, {
      provider: "openai",
      id: "sample",
    }),
};

for (const [name, run] of Object.entries(HARNESSES)) {
  void test(`a turn hears of the program ${name} runs, which leads a group of its own`, async () => {
    const folder = mkdtempSync(join(tmpdir(), "turn-programs-"));
    try {
      const heard: ChildProcess[] = [];
      const grouped: boolean[] = [];
      const started = (child: ChildProcess) => {
        heard.push(child);
        // A signal to the group reaches it only where the program leads one.
        if (child.pid !== undefined) grouped.push(process.kill(-child.pid, 0));
      };
      const told = run(ending(folder)).pipe(Effect.provideService(TurnPrograms, { started }));
      await Effect.runPromise(Effect.exit(told));
      assert.equal(heard.length, 1);
      assert.deepEqual(grouped, [true]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
}
