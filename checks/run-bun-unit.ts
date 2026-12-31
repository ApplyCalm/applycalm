// Runs the Bun unit tests across parallel worker shards so a single serial process does not stall
// `bun run check`. Skips the guard suite only when check:repo is running it with coverage.
import { existsSync, readdirSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, relative, sep } from "node:path";
import { checkCores } from "./lib.ts";
import { readPart, runAll, type Part, type Task } from "./run-parallel.ts";

const ROOTS = ["apps", "checks", "packages"] as const;
const SKIP_DIRS = new Set(["node_modules", "dist", ".git"]);
/** The tests that run on Electron's Node, each through its own package's script. */
export const ELECTRON_TESTS = [
  "apps/desktop/tests/renderer/",
  "apps/desktop/tests/storage/",
  "packages/core/",
  "packages/harness-bridge/",
] as const;
const GUARD_PREFIX = "packages/browser-engine/tests/guard/";
// Isolated subprocess suites safe under `bun test --concurrent`, ordered slowest first.
const CONCURRENT_FILES = [
  "apps/desktop/tests/main/codex-settings.test.ts",
  "apps/desktop/tests/main/provider-check.test.ts",
  "apps/desktop/tests/main/import-harness.test.ts",
  "apps/desktop/tests/main/sign-in-file.test.ts",
] as const;

export interface TestShard {
  readonly files: readonly string[];
  readonly concurrent: boolean;
}

function walkTests(root: string, dir: string, found: string[]): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTests(root, full, found);
    } else if (/\.test\.tsx?$/.test(entry.name)) {
      found.push(relative(root, full).split(sep).join("/"));
    }
  }
}

/** Discovers every Bun unit test under `root`, sorted for deterministic sharding. */
export function findBunUnitFiles(root: string, skipGuard: boolean): string[] {
  const found: string[] = [];
  for (const folder of ROOTS) walkTests(root, join(root, folder), found);
  return found
    .filter((file) => {
      if (ELECTRON_TESTS.some((prefix) => file.startsWith(prefix))) return false;
      return !(skipGuard && file.startsWith(GUARD_PREFIX));
    })
    .toSorted();
}

/** The files of one machine's part. Together the parts hold each file once. */
export const filesIn = (files: readonly string[], part: Part): string[] =>
  files.filter((_, at) => at % part.of === part.index - 1);

/** Splits `files` round-robin across up to `workers` non-empty shards. */
export function shardFiles(files: readonly string[], workers: number): string[][] {
  // After PDF.js loads, Bun 1.4.5 can lose the core count. A NaN length would drop every file.
  const count = Math.min(files.length, Number.isSafeInteger(workers) && workers > 0 ? workers : 1);
  if (count === 0) return [];
  const shards: string[][] = Array.from({ length: count }, () => []);
  for (const [index, file] of files.entries()) {
    shards[index % count]?.push(file);
  }
  return shards;
}

/** Places isolated subprocess suites into concurrent shards and keeps all other files sequential. */
export function planShards(files: readonly string[], workers: number): TestShard[] {
  const rank = new Map<string, number>(CONCURRENT_FILES.map((file, index) => [file, index]));
  const concurrent: string[] = [];
  const sequential: string[] = [];
  for (const file of files) {
    if (rank.has(file)) concurrent.push(file);
    else sequential.push(file);
  }
  concurrent.sort((left, right) => (rank.get(left) ?? 0) - (rank.get(right) ?? 0));
  const planned: TestShard[] = [];
  if (concurrent.length > 0) {
    const [heaviest, ...rest] = concurrent;
    if (heaviest !== undefined && rest.length > 0 && workers >= 2) {
      planned.push({ files: [heaviest], concurrent: true });
      const restWorkers = Math.min(2, workers - 1);
      for (const group of shardFiles(rest, restWorkers)) {
        planned.push({ files: group, concurrent: true });
      }
    } else {
      planned.push({ files: concurrent, concurrent: true });
    }
  }
  const seqWorkers = Math.max(1, Math.min(3, workers));
  for (const group of shardFiles(sequential, seqWorkers)) {
    planned.push({ files: group, concurrent: false });
  }
  return planned;
}

// A bare name is a search filter. It also picks up the same test in a checkout under dist.
export const shardArgs = (shard: TestShard): string[] => [
  "test",
  ...(shard.concurrent ? ["--concurrent"] : []),
  ...shard.files.map((file) => `./${file}`),
];

/**
 * The commands that run `files`. With `cores`, no process runs its tests side by side, since
 * each of those tests starts programs of its own.
 */
export function unitTasks(files: readonly string[], cores: number | undefined): Task[] {
  const workers = Math.min(4, cores ?? Math.max(1, availableParallelism() - 2));
  return planShards(files, workers).map((shard, index) => ({
    name: `bun ${index}`,
    command: "bun",
    args: shardArgs(cores === undefined ? shard : { ...shard, concurrent: false }),
  }));
}

async function main(): Promise<void> {
  const skipGuard = process.env["APPLYCALM_GUARD_IN_REPO_CHECK"] === "1";
  const part = readPart(process.argv[2] ?? "1/1");
  const files = filesIn(findBunUnitFiles(process.cwd(), skipGuard), part);
  if (files.length === 0) throw new Error("No Bun unit tests found");
  const cores = checkCores(process.env);
  const results = await runAll(unitTasks(files, cores), undefined, cores);
  const failed = results.filter((result) => result.code !== 0);
  if (failed.length === 0) {
    console.log(`Bun unit tests passed: ${files.length} files across ${results.length} shards.`);
    return;
  }
  for (const result of failed) process.stderr.write(result.output);
  process.exitCode = 1;
}

if (import.meta.main) await main();
