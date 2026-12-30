#!/usr/bin/env bun
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const [test, group] = process.argv.slice(2);
assert.equal(test, "--test");
assert.ok(group === "shared" || group === "detached");
// The child holds the output after this process exits. Give it a limit if the test stops early.
const child = spawn("sleep", ["60"], { detached: group === "detached", stdio: "inherit" });
assert.ok(child.pid);
child.unref();
console.log("pid", child.pid);
