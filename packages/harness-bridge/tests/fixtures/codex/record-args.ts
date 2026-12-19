#!/usr/bin/env bun
// Stand-in Codex executable for harness.test.ts: answers any version and records probe args.
import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
if (args[0] === "--version") {
  console.log(process.env["APPLYCALM_FAKE_VERSION"] ?? "codex-cli 0.174.0");
  process.exit(0);
}
const capture = process.env["APPLYCALM_CAPTURE_ARGS"];
if (capture !== undefined && capture !== "") {
  writeFileSync(capture, `${JSON.stringify(args)}\n`);
}
// The parent can send initialize before this script starts. Read through its newline before
// exiting so the parent can finish writing even when the pipe splits the request.
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  if (chunk.includes("\n")) process.exit(0);
});
