#!/usr/bin/env bun
// Stand-in Codex executable for harness.test.ts: answers any version and records probe args.
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const args = process.argv.slice(2);
if (args[0] === "--version") {
  console.log(process.env["APPLYCALM_FAKE_VERSION"] ?? "codex-cli 0.174.0");
  process.exit(0);
}
const capture = process.env["APPLYCALM_CAPTURE_ARGS"];
if (capture !== undefined && capture !== "") {
  writeFileSync(capture, `${JSON.stringify(args)}\n`);
}
// Read the first request before closing so the parent's initialize write never races into EPIPE.
const lines = createInterface({ input: process.stdin });
await lines[Symbol.asyncIterator]().next();
lines.close();
process.exit(0);
