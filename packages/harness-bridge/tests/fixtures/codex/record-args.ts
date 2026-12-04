#!/usr/bin/env bun
// Stand-in Codex executable for harness.test.ts: answers the pinned version and records probe args.
import { writeFileSync } from "node:fs";
import { PINNED_VERSION } from "../../../src/codex/probe.ts";

const args = process.argv.slice(2);
if (args[0] === "--version") {
  console.log(`codex-cli ${PINNED_VERSION}`);
  process.exit(0);
}
const capture = process.env["APPLYCALM_CAPTURE_ARGS"];
if (capture !== undefined && capture !== "") {
  writeFileSync(capture, `${JSON.stringify(args)}\n`);
}
process.exit(0);
