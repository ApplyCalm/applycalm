// Runs independent check, typecheck and test commands concurrently without a shell.
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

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

async function runOne(task: Task): Promise<TaskResult> {
  const started = Date.now();
  const child = Bun.spawn([task.command, ...task.args], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { name: task.name, code, output: `${stdout}${stderr}`, ms: Date.now() - started };
}

/** Runs every command in `tasks` concurrently and returns their results in input order. */
export function runAll(tasks: readonly Task[]): Promise<TaskResult[]> {
  return Promise.all(tasks.map(runOne));
}

async function main(): Promise<void> {
  const group = process.argv[2] ?? "";
  const tasks = GROUPS.get(group);
  if (tasks === undefined) {
    console.error(`usage: bun checks/run-parallel.ts <${[...GROUPS.keys()].join("|")}>`);
    process.exit(2);
  }
  if (group === "typecheck") mkdirSync(TSC_CACHE, { recursive: true });
  const results = await runAll(tasks);
  const failed = results.filter((result) => result.code !== 0);
  for (const result of failed.length > 0 ? failed : results) {
    const label = result.code === 0 ? "ok" : `FAIL(${String(result.code)})`;
    console.log(`[${result.name}] ${label} (${String(result.ms)} ms)`);
    if (result.code !== 0 && result.output.trim() !== "") process.stderr.write(result.output);
  }
  if (failed.length > 0) process.exit(1);
}

if (import.meta.main) await main();
