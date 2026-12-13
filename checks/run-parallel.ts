// Runs independent check, typecheck and test commands concurrently without a shell.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export interface Task {
  readonly name: string;
  readonly command: string;
  readonly args: readonly string[];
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

const GROUPS: ReadonlyMap<string, readonly Task[]> = new Map([
  [
    "typecheck",
    [
      tsc("root"),
      tsc("spikes", "spikes"),
      tsc("desktop", "apps/desktop"),
      tsc("ui", "packages/ui"),
      tsc("browser-engine", "packages/browser-engine"),
      tsc("core", "packages/core"),
      tsc("harness-bridge", "packages/harness-bridge"),
      tsc("resume-engine", "packages/resume-engine"),
    ],
  ],
  [
    "test",
    [
      {
        name: "bun-unit",
        command: "bun",
        args: [
          "test",
          "--path-ignore-patterns",
          "apps/desktop/tests/renderer/**",
          "--path-ignore-patterns",
          "apps/desktop/tests/storage/**",
          "--path-ignore-patterns",
          "packages/core/**",
          "--path-ignore-patterns",
          "packages/harness-bridge/**",
        ],
      },
      { name: "desktop-unit", command: "bun", args: ["apps/desktop/scripts/unit.ts"] },
      { name: "core", command: "bun", args: ["packages/core/scripts/test.ts"] },
      { name: "harness-bridge", command: "bun", args: ["packages/harness-bridge/scripts/test.ts"] },
    ],
  ],
  [
    "check",
    [
      { name: "fmt:check", command: "bun", args: ["run", "fmt:check"] },
      { name: "lint", command: "bun", args: ["run", "lint"] },
      { name: "typecheck", command: "bun", args: ["run", "typecheck"] },
      { name: "test", command: "bun", args: ["run", "test"] },
      { name: "check:repo", command: "bun", args: ["run", "check:repo"] },
    ],
  ],
]);

async function runOne(task: Task, env?: Record<string, string | undefined>): Promise<TaskResult> {
  const started = Date.now();
  let child;
  try {
    child = Bun.spawn([task.command, ...task.args], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      ...(env === undefined ? {} : { env }),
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

/** Runs every command in `tasks` concurrently and returns their results in input order. */
export function runAll(
  tasks: readonly Task[],
  env?: Record<string, string | undefined>,
): Promise<TaskResult[]> {
  return Promise.all(tasks.map((task) => runOne(task, env)));
}

/**
 * Runs `tasks` as `runAll` does, with a temporary folder of their own, which goes once they end
 * with whatever they left in it. A test that forgot its folder had left 15 GB by 2026-12-07.
 */
export async function runInOwnTemp(tasks: readonly Task[]): Promise<TaskResult[]> {
  const temp = mkdtempSync(join(tmpdir(), "applycalm-tests-"));
  const results = await runAll(tasks, { ...process.env, TMPDIR: temp }).catch((error: unknown) => {
    removed(temp);
    throw error;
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
  const tasks = GROUPS.get(group);
  if (tasks === undefined) {
    console.error(`usage: bun checks/run-parallel.ts <${[...GROUPS.keys()].join("|")}>`);
    process.exit(2);
  }
  if (group === "typecheck") mkdirSync(TSC_CACHE, { recursive: true });
  report(await (group === "test" ? runInOwnTemp(tasks) : runAll(tasks)));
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
