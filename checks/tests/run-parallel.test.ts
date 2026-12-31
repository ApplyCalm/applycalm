import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { checkCores } from "../lib.ts";
import {
  electronTasks,
  planOf,
  readPart,
  runAll,
  runInOwnTemp,
  type Task,
  type TaskResult,
} from "../run-parallel.ts";

const REPOSITORY = resolve(import.meta.dirname, "..", "..");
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

void test("runInOwnTemp leaves no folder behind when git, which it asks first, is not there", async () => {
  const place = mkdtempSync(join(tmpdir(), "applycalm-no-git-"));
  const { PATH, TMPDIR } = process.env;
  try {
    Object.assign(process.env, { PATH: place, TMPDIR: place });
    await assert.rejects(runInOwnTemp([]));
    assert.deepEqual(readdirSync(place), []);
  } finally {
    Object.assign(process.env, { PATH, TMPDIR });
    if (TMPDIR === undefined) delete process.env["TMPDIR"];
    rmSync(place, { recursive: true, force: true });
  }
});

void test("a run that breaks off names its cause and the folder it could not remove", async () => {
  const breaks: Task = {
    name: "breaks",
    command: process.execPath,
    args: [],
    get env(): NodeJS.ProcessEnv {
      throw new Error("planted break");
    },
  };
  const locks = { name: "locks", command: process.execPath, args: [LOCKS] };
  const place = mkdtempSync(join(tmpdir(), "applycalm-breaks-"));
  // Another program may write there too, as Apple's git does with a cache of its own.
  writeFileSync(join(place, "xcrun_db"), "");
  const made = () => readdirSync(place).filter((name) => name.startsWith("applycalm-tests-"));
  const { TMPDIR } = process.env;
  try {
    process.env["TMPDIR"] = place;
    const error: unknown = await runInOwnTemp([locks, breaks], 1).catch((why: unknown) => why);
    const [left = "", ...more] = made();
    assert.deepEqual(more, []);
    assert.ok(error instanceof Error);
    assert.ok(error.message.includes(`Could not remove ${join(place, left)}:`), error.message);
    assert.ok(error.cause instanceof Error);
    assert.equal(error.cause.message, "planted break");
  } finally {
    if (TMPDIR === undefined) delete process.env["TMPDIR"];
    else process.env["TMPDIR"] = TMPDIR;
    for (const temp of made())
      for (const name of readdirSync(join(place, temp))) chmodSync(join(place, temp, name), 0o700);
    rmSync(place, { recursive: true, force: true });
  }
});

/** Runs four tasks through `run` and answers their results and how many each saw at work. */
async function peaksOf(run: (tasks: readonly Task[]) => Promise<TaskResult[]>) {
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
    const results = await run([make("one"), make("two"), make("three"), make("four")]);
    const peaks = readdirSync(dir)
      .filter((name) => name.startsWith("peak-"))
      .map((name) => Number(readFileSync(join(dir, name), "utf8")));
    return { results, peaks };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

void test("runAll respects a concurrency limit and preserves task order", async () => {
  const { results, peaks } = await peaksOf((tasks) => runAll(tasks, undefined, 2));
  assert.deepEqual(
    results.map(({ name, output, code }) => ({ name, out: output.trim(), code })),
    [
      { name: "one", out: "one", code: 0 },
      { name: "two", out: "two", code: 0 },
      { name: "three", out: "three", code: 0 },
      { name: "four", out: "four", code: 0 },
    ],
  );
  assert.equal(peaks.length, 4);
  assert.ok(
    peaks.every((peak) => peak >= 1 && peak <= 2),
    `peaks: ${peaks.join(",")}`,
  );
});

void test("runInOwnTemp runs one task at a time when told to", async () => {
  const { results, peaks } = await peaksOf((tasks) => runInOwnTemp(tasks, 1));
  assert.deepEqual(
    results.map(({ name, code }) => ({ name, code })),
    ["one", "two", "three", "four"].map((name) => ({ name, code: 0 })),
  );
  assert.deepEqual(peaks, [1, 1, 1, 1]);
});

void test("APPLYCALM_CHECK_CORES is a whole number from 1, or not set", () => {
  assert.equal(checkCores({}), undefined);
  assert.equal(checkCores({ APPLYCALM_CHECK_CORES: "3" }), 3);
  // The last two are past what a number holds exactly, and a tool would read the last as 1e+21.
  const tooLarge = ["9007199254740992", "1000000000000000000000"];
  for (const wrong of ["", "0", "-1", "1.5", "three", ...tooLarge]) {
    assert.throws(() => checkCores({ APPLYCALM_CHECK_CORES: wrong }), /APPLYCALM_CHECK_CORES/);
  }
});

const names = (group: string, cores: number | undefined) =>
  planOf(group, cores)?.tasks.map((task) => task.name);

/** How a group's tasks are told to share three cores. */
const told = (group: string) => {
  const plan = planOf(group, 3);
  return {
    limit: plan?.limit,
    flags: plan?.tasks.flatMap((task) => task.args.filter((arg) => arg.endsWith("=3"))),
    go: [...new Set(plan?.tasks.map((task) => task.env?.["GOMAXPROCS"]))],
  };
};

void test("a set number of cores leaves no task of a group out", () => {
  for (const group of ["check", "test", "typecheck"]) {
    assert.ok((names(group, undefined) ?? []).length > 0);
    assert.deepEqual(names(group, 3), names(group, undefined));
  }
});

void test("the tasks of a group share the cores that are set", () => {
  assert.deepEqual(told("check"), { limit: 1, flags: ["--threads=3", "--threads=3"], go: ["3"] });
  assert.deepEqual(told("test"), { limit: 1, flags: ["--test-concurrency=3"], go: ["3"] });
  assert.deepEqual(told("typecheck"), { limit: 3, flags: [], go: ["1"] });
});

void test("without a set number of cores a group runs as before", () => {
  for (const [group, limit] of [
    ["check", undefined],
    ["test", undefined],
    ["typecheck", 4],
  ] as const) {
    const plan = planOf(group, undefined);
    assert.equal(plan?.limit, limit);
    assert.ok(
      plan?.tasks.every(
        (task) => !task.args.some((arg) => /^--(?:threads|test-concurrency)/.test(arg)),
      ),
    );
    assert.ok(plan?.tasks.every((task) => task.env?.["GOMAXPROCS"] === undefined));
  }
});

/** Which shards of each suite `tasks` run, such as `1/2` and `2/2`, in the order of their numbers. */
function sharesOf(tasks: readonly Task[]): Map<string, string[]> {
  const shares = new Map<string, string[]>();
  for (const { args } of tasks) {
    const [script = "", ...rest] = args;
    const share = rest.find((arg) => /\d+\/\d+$/.test(arg))?.replace("--test-shard=", "") ?? "1/1";
    shares.set(script, [...(shares.get(script) ?? []), share]);
  }
  return shares;
}

/** Asserts that `tasks` run every unit suite whole: a share that nobody runs is lost in silence. */
function runsEveryTest(tasks: readonly Task[]): void {
  const shares = sharesOf(tasks);
  assert.deepEqual([...shares.keys()].toSorted(), [
    "apps/desktop/scripts/unit.ts",
    "checks/run-bun-unit.ts",
    "packages/core/scripts/test.ts",
    "packages/harness-bridge/scripts/test.ts",
  ]);
  for (const [script, held] of shares)
    assert.deepEqual(
      held,
      held.map((_, index) => `${index + 1}/${held.length}`),
      script,
    );
}

void test("the processes of a suite share all of its files", () => {
  const { tasks = [] } = planOf("test", undefined) ?? {};
  runsEveryTest(tasks);
  assert.deepEqual(tasks.slice(1), electronTasks());
});

void test("the parts of the tests hold every test once, however many there are", () => {
  for (const of of [2, 3, 4]) {
    const parts = Array.from({ length: of }, (_, index) => `test:${index + 1}/${of}`);
    runsEveryTest(parts.flatMap((part) => planOf(part, undefined)?.tasks ?? []));
  }
});

void test("a part that does not exist is refused", () => {
  for (const wrong of ["0/4", "5/4", "1/0", "4", "1/4/2", "", "a/4"])
    assert.throws(() => readPart(wrong), /is no share of the tests/, wrong);
  assert.throws(() => planOf("test:5/4", undefined), /is no share of the tests/);
});

void test("the jobs of GitHub's check run all that the whole check runs", () => {
  const workflow = readFileSync(join(REPOSITORY, ".github/workflows/check.yml"), "utf8");
  const listed = [...workflow.matchAll(/^ +part: \[(.*)\]$/gm)].map(([, list = ""]) =>
    list.split(",").map((part) => part.trim().replaceAll('"', "")),
  );
  const [checks = [], coverage = []] = listed;
  assert.equal(listed.length, 2);
  const tests = checks.filter((part) => part.startsWith("test:"));
  runsEveryTest(tests.flatMap((part) => planOf(part, undefined)?.tasks ?? []));
  const others = checks.filter((part) => !part.startsWith("test:"));
  assert.deepEqual(
    [...others.flatMap((part) => planOf(part, undefined)?.tasks ?? []), { name: "test" }].map(
      ({ name }) => name,
    ),
    planOf("check", undefined)?.tasks.map(({ name }) => name),
  );
  assert.deepEqual(
    coverage,
    coverage.map((_, index) => `${index + 1}/${coverage.length}`),
  );
});
