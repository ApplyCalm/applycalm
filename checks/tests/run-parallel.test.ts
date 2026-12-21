import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { runAll, runInOwnTemp, type Task } from "../run-parallel.ts";

const FIXTURE = resolve(import.meta.dirname, "fixtures", "echo-exit.ts");
const LEAVES = resolve(import.meta.dirname, "fixtures", "leave-temp.ts");
const LOCKS = resolve(import.meta.dirname, "fixtures", "lock-temp.ts");
const REPORTS = resolve(import.meta.dirname, "fixtures", "report-large.ts");

/** Checks that `printed` is one folder named as `name` says, in the runner's own temporary folder. */
function assertMadeInOwnTemp(printed: string, name: RegExp): void {
  assert.equal(dirname(dirname(printed)), resolve(tmpdir()));
  assert.match(basename(dirname(printed)), /^applycalm-tests-\w+$/);
  assert.match(basename(printed), name);
}

/** Where `a` and `b` first differ, or the length of the shorter when one begins the other. */
function firstUnlike(a: string, b: string): number {
  let at = 0;
  while (at < a.length && at < b.length && a[at] === b[at]) at += 1;
  return at;
}

const childTask = (name: string, out: string, err: string, code: number): Task => ({
  name,
  command: process.execPath,
  args: [FIXTURE, out, err, String(code)],
});

void test("runAll succeeds when every command exits zero and keeps task order", async () => {
  const results = await runAll([
    childTask("first", "one", "", 0),
    childTask("second", "two", "", 0),
  ]);
  assert.deepEqual(
    results.map(({ name, code }) => ({ name, code })),
    [
      { name: "first", code: 0 },
      { name: "second", code: 0 },
    ],
  );
  assert.equal(results[0]?.output.trim(), "one");
  assert.equal(results[1]?.output.trim(), "two");
});

void test("each failed task's line and whole output reach a pipe read only after the report", async () => {
  // The error output is read once the report has returned, or once the process ended without it,
  // as a slow reader such as CI's log does. A process that ended first leaves the rest unwritten.
  const child = spawn(process.execPath, [REPORTS], { stdio: ["ignore", "pipe", "pipe"] });
  child.stderr.pause();
  let said = "";
  let written = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  const reported = new Promise<void>((done) => {
    child.stdout.on("data", (chunk: string) => {
      said += chunk;
      if (said.includes("reported")) done();
    });
  });
  // Both waits start with the child, so one that fails to start is reported once.
  await Promise.all([
    once(child, "close"),
    (async () => {
      await Promise.race([reported, once(child, "exit")]);
      child.stderr.on("data", (chunk: string) => {
        written += chunk;
      });
      child.stderr.resume();
    })(),
  ]);
  assert.equal(child.exitCode, 1);
  assert.equal(said, "reported\n");
  const whole = `[alpha] FAIL(1) (0 ms)\n${"x".repeat(2_000_000)}ALPHA-END\n[beta] FAIL(2) (0 ms)\nbeta broke\n`;
  assert.ok(
    written === whole,
    `${String(written.length)} of ${String(whole.length)} characters arrived, the first unlike at ${String(firstUnlike(written, whole))}`,
  );
});

void test("runAll waits for every task and reports the failing task's exit code and output", async () => {
  const results = await runAll([childTask("ok", "fine", "", 0), childTask("bad", "", "broken", 2)]);
  assert.equal(results[0]?.code, 0);
  assert.equal(results[1]?.code, 2);
  assert.match(results[1]?.output ?? "", /broken/);
});

void test("runInOwnTemp removes the temporary folders its tasks leave", async () => {
  const [result] = await runInOwnTemp([
    { name: "leaves", command: process.execPath, args: [LEAVES] },
  ]);
  const left = result?.output.trim() ?? "";
  assert.equal(result?.code, 0);
  assertMadeInOwnTemp(left, /^applycalm-left-\w+$/);
  const stayed = { folder: existsSync(left), temp: existsSync(dirname(left)) };
  rmSync(left, { recursive: true, force: true });
  assert.deepEqual(stayed, { folder: false, temp: false });
});

void test("runAll reports a command that cannot start as a failed task, after the others end", async () => {
  const results = await runAll([
    { name: "missing", command: "/nonexistent/no-such-program", args: [] },
    childTask("ok", "fine", "", 0),
  ]);
  assert.equal(results[0]?.name, "missing");
  assert.notEqual(results[0]?.code, 0);
  assert.match(results[0]?.output ?? "", /no-such-program/);
  assert.equal(results[1]?.code, 0);
});

void test("runInOwnTemp keeps every task's result when it cannot remove its folder, and fails", async () => {
  const results = await runInOwnTemp([
    { name: "locks", command: process.execPath, args: [LOCKS] },
    childTask("broken", "", "broken", 2),
  ]);
  const locked = results[0]?.output.trim() ?? "";
  assertMadeInOwnTemp(locked, /^applycalm-locked-\w+$/);
  chmodSync(locked, 0o700);
  rmSync(locked, { recursive: true, force: true });
  const temp = dirname(locked);
  assert.match(temp, /\/applycalm-tests-[^/]+$/);
  rmSync(temp, { recursive: true, force: true });
  assert.deepEqual(
    results.map(({ name, code }) => ({ name, code })),
    [
      { name: "locks", code: 0 },
      { name: "broken", code: 2 },
      { name: "temporary folder", code: 1 },
    ],
  );
  assert.match(results[1]?.output ?? "", /broken/);
  assert.match(results[2]?.output ?? "", /applycalm-tests-/);
  assert.match(results[2]?.output ?? "", /\bE[A-Z]+\b/);
});

void test("runAll respects a concurrency limit and preserves task order", async () => {
  const dir = mkdtempSync(join(tmpdir(), "applycalm-limit-"));
  const script = [
    'const fs = require("node:fs");',
    'const path = require("node:path");',
    'const dir = process.env["LIMIT_DIR"];',
    'const id = process.env["TASK_ID"];',
    "const lock = path.join(dir, `active-${id}`);",
    'fs.writeFileSync(lock, "");',
    'const seen = fs.readdirSync(dir).filter((n) => n.startsWith("active-")).length;',
    "fs.writeFileSync(path.join(dir, `peak-${id}`), String(seen));",
    "setTimeout(() => { fs.unlinkSync(lock); console.log(id); }, 40);",
  ].join(" ");
  const make = (id: string): Task => ({
    name: id,
    command: process.execPath,
    args: ["-e", script],
    env: { ...process.env, LIMIT_DIR: dir, TASK_ID: id },
  });
  try {
    const results = await runAll(
      [make("one"), make("two"), make("three"), make("four")],
      undefined,
      2,
    );
    assert.deepEqual(
      results.map(({ name, output, code }) => ({ name, out: output.trim(), code })),
      [
        { name: "one", out: "one", code: 0 },
        { name: "two", out: "two", code: 0 },
        { name: "three", out: "three", code: 0 },
        { name: "four", out: "four", code: 0 },
      ],
    );
    const peaks = readdirSync(dir)
      .filter((name) => name.startsWith("peak-"))
      .map((name) => Number(readFileSync(join(dir, name), "utf8")));
    assert.equal(peaks.length, 4);
    assert.ok(
      peaks.every((peak) => peak >= 1 && peak <= 2),
      `peaks: ${peaks.join(",")}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
