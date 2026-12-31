// Runs independent check, typecheck and test commands concurrently without a shell.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { checkCores, withoutRepository } from "./lib.ts";

export interface Task {
  readonly name: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly cwd?: string;
  /** The option that tells the command how many threads or processes of its own to use. */
  readonly coresFlag?: string;
}

export interface TaskResult {
  readonly name: string;
  readonly code: number;
  readonly output: string;
  readonly ms: number;
}

const LOCAL_TSC = resolve(import.meta.dirname, "..", "node_modules", ".bin", "tsc");
const TSC_CACHE = resolve(import.meta.dirname, "..", "node_modules", ".cache", "applycalm-tsc");

const tsc = (name: string, project?: string): Task => {
  const cacheFile = resolve(TSC_CACHE, `${name}.tsbuildinfo`);
  const base = ["--noEmit", "--incremental", "--tsBuildInfoFile", cacheFile];
  return {
    name,
    command: LOCAL_TSC,
    args: project === undefined ? base : [...base, "-p", project],
  };
};

/**
 * A suite whose files Node runs one after another in a process, as `parts` processes that share them.
 * Many of its tests only wait, so several processes take little more of the computer than one.
 */
const inParts = (name: string, script: string, parts: number): Task[] =>
  Array.from({ length: parts }, (_, index) => ({
    name: `${name} ${index + 1}`,
    command: "bun",
    args: [script, `--test-shard=${index + 1}/${parts}`],
  }));

/** The unit suites on Electron's Node, which `checks/coverage.ts` runs too. */
export const ELECTRON_SUITES: readonly Task[] = [
  ...inParts("desktop-unit", "apps/desktop/scripts/unit.ts", 5),
  ...inParts("core", "packages/core/scripts/test.ts", 2),
  {
    name: "harness-bridge",
    command: "bun",
    args: ["packages/harness-bridge/scripts/test.ts"],
    coresFlag: "--test-concurrency",
  },
];

const GROUPS: ReadonlyMap<string, readonly Task[]> = new Map([
  [
    "typecheck",
    [
      tsc("root"),
      tsc("desktop", "apps/desktop"),
      tsc("mobile", "apps/mobile"),
      tsc("ui", "packages/ui"),
      tsc("browser-engine", "packages/browser-engine"),
      tsc("core", "packages/core"),
      tsc("harness-bridge", "packages/harness-bridge"),
      tsc("resume-engine", "packages/resume-engine"),
      tsc("server-contract", "packages/server-contract"),
      tsc("spikes", "spikes"),
    ],
  ],
  ["typecheck:spikes", [tsc("spikes", "spikes")]],
  [
    "test",
    [{ name: "bun-unit", command: "bun", args: ["checks/run-bun-unit.ts"] }, ...ELECTRON_SUITES],
  ],
  [
    "check",
    [
      { name: "fmt:check", command: "bun", args: ["run", "fmt:check"], coresFlag: "--threads" },
      { name: "lint", command: "bun", args: ["run", "lint"], coresFlag: "--threads" },
      { name: "typecheck", command: "bun", args: ["run", "typecheck"] },
      { name: "check:repo", command: "bun", args: ["run", "check:repo"] },
      {
        name: "test",
        command: "bun",
        args: ["run", "test"],
        env: { APPLYCALM_GUARD_IN_REPO_CHECK: "1" },
      },
    ],
  ],
]);

/** `task` told to use `cores`. The type checks are Go programs, which read GOMAXPROCS. */
const heldTo = (task: Task, cores: number): Task => ({
  ...task,
  args: task.coresFlag === undefined ? task.args : [...task.args, `${task.coresFlag}=${cores}`],
  env: { ...task.env, GOMAXPROCS: String(cores) },
});

export interface Plan {
  readonly tasks: readonly Task[];
  /** How many of them run at once, or undefined for all. */
  readonly limit: number | undefined;
}

/** What `group` runs. With `cores` it runs the same tasks, and they use about that many cores. */
export function planOf(group: string, cores: number | undefined): Plan | undefined {
  const tasks = GROUPS.get(group);
  if (tasks === undefined) return undefined;
  const types = group === "typecheck";
  if (cores === undefined) return { tasks, limit: types ? 4 : undefined };
  // The projects' type checks take a core each. Any other task spreads over all the cores itself.
  return {
    tasks: tasks.map((task) => heldTo(task, types ? 1 : cores)),
    limit: types ? cores : 1,
  };
}

async function runOne(task: Task, env?: Record<string, string | undefined>): Promise<TaskResult> {
  const started = Date.now();
  const mergedEnv = task.env === undefined ? env : { ...(env ?? process.env), ...task.env };
  let child;
  try {
    child = Bun.spawn([task.command, ...task.args], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      ...(mergedEnv === undefined ? {} : { env: mergedEnv }),
      ...(task.cwd === undefined ? {} : { cwd: task.cwd }),
    });
  } catch (error) {
    // A command that cannot start fails as a shell would fail it, and the others still end first.
    return { name: task.name, code: 127, output: `${String(error)}\n`, ms: Date.now() - started };
  }
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { name: task.name, code, output: `${stdout}${stderr}`, ms: Date.now() - started };
}

/** Runs every command in `tasks` concurrently (capped by `limit` when given) and keeps input order. */
export async function runAll(
  tasks: readonly Task[],
  env?: Record<string, string | undefined>,
  limit?: number,
): Promise<TaskResult[]> {
  if (limit === undefined || limit >= tasks.length) {
    return Promise.all(tasks.map((task) => runOne(task, env)));
  }
  const results: TaskResult[] = Array.from({ length: tasks.length });
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < tasks.length) {
      const index = next;
      next += 1;
      const task = tasks[index];
      if (task !== undefined) results[index] = await runOne(task, env);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, limit) }, worker));
  return results;
}

/**
 * Runs `tasks` as `runAll` does, with a temporary folder of their own, which goes once they end
 * with whatever they left in it. A test that forgot its folder had left 15 GB by 2026-12-07. They
 * run without the hook's git variables, so a test that uses git cannot reach this repository.
 */
export async function runInOwnTemp(tasks: readonly Task[], limit?: number): Promise<TaskResult[]> {
  // Git answers this, or fails, before there is a folder to remove.
  const env = withoutRepository();
  const temp = mkdtempSync(join(tmpdir(), "applycalm-tests-"));
  const results = await runAll(tasks, { ...env, TMPDIR: temp }, limit).catch((error: unknown) => {
    const [left] = removed(temp);
    throw left === undefined ? error : new Error(left.output, { cause: error });
  });
  return [...results, ...removed(temp)];
}

/** Removes `temp`, or answers a failed result that says why it stays, so no task's result is lost. */
function removed(temp: string): TaskResult[] {
  try {
    rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
    return [];
  } catch (error) {
    const output = `Could not remove ${temp}: ${String(error)}\n`;
    return [{ name: "temporary folder", code: 1, output, ms: 0 }];
  }
}

async function main(): Promise<void> {
  const group = process.argv[2] ?? "";
  const plan = planOf(group, checkCores(process.env));
  if (plan === undefined) {
    console.error(`usage: bun checks/run-parallel.ts <${[...GROUPS.keys()].join("|")}>`);
    process.exit(2);
  }
  const { tasks, limit } = plan;
  if (group === "typecheck" || group === "typecheck:spikes")
    mkdirSync(TSC_CACHE, { recursive: true });
  if (group === "test") {
    report(await runInOwnTemp(tasks, limit));
    return;
  }
  if (group === "check") {
    // Run static checks before test suites so oxlint and tsc do not fight 4 multi-core test runners.
    const staticChecks = tasks.filter((task) => task.name !== "test");
    const testSuites = tasks.filter((task) => task.name === "test");
    const first = await runAll(staticChecks, undefined, limit);
    const second = await runAll(testSuites, undefined, limit);
    report([...first, ...second]);
    return;
  }
  report(await runAll(tasks, undefined, limit));
}

/** Prints a line for every task when none failed, or else a line for each failed task with its output. */
export function report(results: readonly TaskResult[]): void {
  const failed = results.filter((result) => result.code !== 0);
  if (failed.length === 0) {
    for (const result of results) console.log(`[${result.name}] ok (${String(result.ms)} ms)`);
  }
  // A failed task's line goes with its output on one stream, so a log that joins both keeps them together.
  for (const result of failed) {
    process.stderr.write(
      `[${result.name}] FAIL(${String(result.code)}) (${String(result.ms)} ms)\n`,
    );
    // An output with no newline at its end would take the next task's line onto its last line.
    if (result.output.trim() !== "") {
      process.stderr.write(result.output.endsWith("\n") ? result.output : `${result.output}\n`);
    }
  }
  // An exit here would drop what a pipe has not taken yet, which is where bun names a failed test.
  if (failed.length > 0) process.exitCode = 1;
}

if (import.meta.main) await main();
