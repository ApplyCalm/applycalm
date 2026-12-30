#!/usr/bin/env bun
import assert from "node:assert/strict";

const [mode, ...args] = process.argv.slice(2);
assert.equal(mode, "--test");
assert.equal(process.env["ELECTRON_RUN_AS_NODE"], "1");
if (args.length === 0) process.kill(process.pid, "SIGKILL");
if (args[0] === "--exit-127") process.exit(127);
assert.deepEqual(args, ["--flag", "a.test.ts"]);
process.exit(7);
