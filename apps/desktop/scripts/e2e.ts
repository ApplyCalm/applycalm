// Runs the end-to-end tests on Electron's Node, as the owner chose on 2026-12-01, so they need
// no Node install. Build the test app first: bun apps/desktop/scripts/build.ts --test
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Longest suites first (LPT) so heavy files start at t=0 instead of straggling at the tail.
const SLOW_FIRST: readonly string[] = [
  "measured.e2e.ts",
  "fit-card.e2e.ts",
  "held-line.e2e.ts",
  "applications.e2e.ts",
  "fill.e2e.ts",
  "fill-posted.e2e.ts",
  "cvs.e2e.ts",
  "agent-messages.e2e.ts",
  "questions.e2e.ts",
  "workspace.e2e.ts",
  "shown.e2e.ts",
  "settings.e2e.ts",
  "job-run.e2e.ts",
  "snapshot.e2e.ts",
  "downloads.e2e.ts",
  "profile.e2e.ts",
  "applications-live.e2e.ts",
  "tailor.e2e.ts",
  "browser.e2e.ts",
  "cv-sheet.e2e.ts",
];

/** Selects e2e files matching `requested` (exact filename or stem), or all files when empty. */
export function selectE2eFiles(
  all: readonly string[],
  requested: readonly string[],
): readonly string[] {
  if (requested.length === 0) return all;
  const chosen: string[] = [];
  for (const raw of requested) {
    const target = basename(raw);
    const matches = all.filter((name) => name === target || name === `${target}.e2e.ts`);
    if (matches.length === 0) throw new Error(`No e2e test matches "${raw}".`);
    for (const match of matches) if (!chosen.includes(match)) chosen.push(match);
  }
  return chosen;
}

function slowRank(name: string): number {
  const idx = SLOW_FIRST.indexOf(name);
  return idx === -1 ? SLOW_FIRST.length : idx;
}

function orderSlowFirst(names: readonly string[]): string[] {
  return names.toSorted((a, b) => slowRank(a) - slowRank(b) || a.localeCompare(b));
}

function e2eConcurrency(): number {
  return Math.min(12, Math.max(4, availableParallelism() - 2));
}

function fileWeight(name: string, maxSlots: number): number {
  if (name !== "measured.e2e.ts") return 1;
  return Math.min(maxSlots, availableParallelism() >= 8 ? 6 : 3);
}

interface FileEntry {
  readonly name: string;
  readonly file: string;
}

interface FileResult {
  readonly name: string;
  readonly code: number;
  readonly output: string;
  readonly ms: number;
}

function runFile(
  electron: string,
  entry: FileEntry,
  active: Set<ChildProcess>,
): Promise<FileResult> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn(electron, ["--test", entry.file], {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    });
    active.add(child);
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.once("error", (error) => {
      active.delete(child);
      reject(error);
    });
    child.once("close", (code) => {
      active.delete(child);
      resolve({
        name: entry.name,
        code: code ?? 1,
        output: Buffer.concat(chunks).toString("utf8"),
        ms: Date.now() - started,
      });
    });
  });
}

function takeNext(
  queue: FileEntry[],
  freeSlots: number,
  maxSlots: number,
): { readonly entry: FileEntry; readonly weight: number } | undefined {
  for (let i = 0; i < queue.length; i += 1) {
    const entry = queue[i];
    if (entry === undefined) continue;
    const weight = fileWeight(entry.name, maxSlots);
    if (weight <= freeSlots) {
      queue.splice(i, 1);
      return { entry, weight };
    }
  }
  return undefined;
}

function printResult(result: FileResult): void {
  const tag = result.code === 0 ? "PASS" : "FAIL";
  process.stdout.write(`\n[${tag}] ${result.name} (${(result.ms / 1000).toFixed(1)}s)\n`);
  process.stdout.write(result.output);
}

function drainPool(
  electron: string,
  entries: readonly FileEntry[],
  jobs: number,
  active: Set<ChildProcess>,
): Promise<FileResult[]> {
  const queue = [...entries];
  const results: FileResult[] = [];
  let used = 0;
  let running = 0;
  let failed = false;
  return new Promise((resolve, reject) => {
    const onDone = (result: FileResult, weight: number) => {
      if (failed) return;
      used -= weight;
      running -= 1;
      results.push(result);
      printResult(result);
      pump();
    };
    const onError = (error: unknown) => {
      if (failed) return;
      failed = true;
      for (const child of active) child.kill("SIGTERM");
      reject(error instanceof Error ? error : new Error(String(error)));
    };
    const pump = () => {
      if (failed) return;
      if (queue.length === 0 && running === 0) {
        resolve(results);
        return;
      }
      for (let picked = takeNext(queue, jobs - used, jobs); picked !== undefined;) {
        const { entry, weight } = picked;
        used += weight;
        running += 1;
        void runFile(electron, entry, active).then((result) => onDone(result, weight), onError);
        picked = takeNext(queue, jobs - used, jobs);
      }
    };
    pump();
  });
}

async function runPool(
  electron: string,
  entries: readonly FileEntry[],
  jobs: number,
): Promise<FileResult[]> {
  const active = new Set<ChildProcess>();
  const stopAll = (signal: NodeJS.Signals) => {
    for (const child of active) child.kill(signal);
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  process.once("SIGINT", stopAll);
  process.once("SIGTERM", stopAll);
  try {
    return await drainPool(electron, entries, jobs, active);
  } finally {
    process.off("SIGINT", stopAll);
    process.off("SIGTERM", stopAll);
  }
}

async function main(): Promise<void> {
  const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
  const electron: unknown = createRequire(join(desktop, "package.json"))("electron");
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  const folder = join(desktop, "tests", "e2e");
  const all = readdirSync(folder)
    .filter((name) => name.endsWith(".e2e.ts"))
    .toSorted();
  const selected = orderSlowFirst(selectE2eFiles(all, process.argv.slice(2)));
  if (selected.length === 1 && selected[0] !== undefined) {
    const single = spawnSync(electron, ["--test", join(folder, selected[0])], {
      stdio: "inherit",
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    });
    process.exit(single.status ?? 1);
  }
  const started = Date.now();
  const entries = selected.map((name) => ({ name, file: join(folder, name) }));
  const results = await runPool(electron, entries, e2eConcurrency());
  const failed = results.filter((result) => result.code !== 0);
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const passed = results.length - failed.length;
  process.stdout.write(
    `\ne2e summary: ${passed}/${results.length} files passed in ${seconds}s` +
      (failed.length === 0 ? "\n" : ` (failed: ${failed.map((r) => r.name).join(", ")})\n`),
  );
  process.exit(failed.length === 0 ? 0 : 1);
}

if (import.meta.main) await main();
