// The part of the stand-in Claude Code that asks before it acts, in the lines of 2.1.358 with
// `--permission-prompt-tool stdio`. The file "asks" says what it prints, a list for each answer it
// waits for, and "answers" keeps each line it was sent. "asks-early" asks before its first line,
// "asks-leaves" ends as it asks while a program of its own goes on, and "asks-other" has no tool of
// ApplyCalm's.
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const print = (value: object) => process.stdout.write(JSON.stringify(value) + "\n");

/** Prints which tools the turn has. */
function begin(model: string) {
  const ours = model === "asks-other" ? "mcp__applycalm__notes__note" : "mcp__applycalm__ac_ping";
  const tools = ["Bash", ours, "mcp__notes__note"];
  // The person's own server can still be on its way as the turn starts.
  const mcp_servers = [
    { name: "applycalm", status: "connected" },
    { name: "notes", status: "pending" },
  ];
  print({ type: "system", subtype: "init", tools, mcp_servers });
}

/** Leaves a program that holds the output of this one until the turn is over, or the test. */
function leave(folder: string) {
  const waits = 'while [ -d "$1" ] && [ ! -e "$1/turn-over" ]; do sleep 0.05; done';
  const program = spawn("/bin/sh", ["-c", waits, "waits", folder], {
    stdio: ["ignore", "inherit", "ignore"],
  });
  program.unref();
  process.exit(0);
}

export async function askingClaude(folder: string, model: string) {
  const rounds: object[][] = existsSync(join(folder, "asks"))
    ? JSON.parse(readFileSync(join(folder, "asks"), "utf8"))
    : [];
  const early = model === "asks-early";
  let first = true;
  for await (const line of createInterface({ input: process.stdin })) {
    if (!first) appendFileSync(join(folder, "answers"), line + "\n");
    if (first !== early) begin(model);
    first = false;
    const round = rounds.shift();
    if (round === undefined) break;
    for (const asked of round) print(asked);
    if (model === "asks-leaves") return leave(folder);
  }
  print({ type: "result", subtype: "success", is_error: false });
  // Its input stays open, so it waits to be stopped, as Claude Code does.
  await new Promise<void>((done) => process.stdin.once("close", done).resume());
}
